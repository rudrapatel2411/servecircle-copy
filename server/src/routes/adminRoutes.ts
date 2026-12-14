import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import {
  AccountStatus,
  ApplicationStatus,
  AppointmentStatus,
  ApprovalDecision,
  AssessmentOutcome,
  AttendanceStatus,
  BookingMode,
  BookingPaymentStatus,
  BookingStatus,
  DemoPaymentStatus,
  NotificationPriority,
  Prisma,
  SkillApprovalStatus,
  SubscriptionTier,
  TrainingStatus,
  UserRole,
  WorkerLevel,
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { AppError, asyncHandler } from '../lib/errors.js';
import { requireAuth, requireRole, invalidateSessionCache } from '../middleware/auth.js';
import { invalidateDemoWorkersCache } from './authRoutes.js';
import { assertValidApplicationTransition, assertValidAppointmentTransition } from '../services/workflowRules.js';
import { createNotification } from '../services/notificationService.js';
import { recordAdminAudit } from '../services/auditService.js';
import { encryptWorkerIdQr } from '../lib/idCardCrypto.js';
import { getMatchingConfig, updatePlatformConfig } from '../services/configService.js';
import { evaluateWorkerFastEligibility } from '../services/presenceService.js';
import { pairSupervisedJunior } from '../services/executionService.js';
import {
  listWarrantyClaimsForAdmin,
  resolveWarrantyClaim,
  waiveWorkerStrikesAndCooldown,
} from '../services/warrantyService.js';
import { notifyCityManagersForRookie } from '../services/trainingService.js';
import { TrainingEnrollmentStatus } from '@prisma/client';
import {
  createAdminCoupon,
  deleteAdminCoupon,
  listAdminCoupons,
  updateAdminCoupon,
} from '../services/couponService.js';
import { CouponDiscountType } from '@prisma/client';
import {
  assignWorkersToWorkOrder,
  getAdminB2BOverview,
  markAdminB2BInvoicePaid,
  replyAdminB2BSupportTicket,
  reviewB2BContract,
  updateAdminB2BWorkOrderStatus,
} from '../services/b2bService.js';
import { adminDispatchEmergencyWorker } from '../services/bookingService.js';
import { haversineDistanceKm } from '../services/geoService.js';
import { enqueueNotificationOutbox, flushNotificationOutbox } from '../services/outboxService.js';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole(UserRole.ADMIN));

const ACTIVE_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.SCHEDULED,
  AppointmentStatus.RESCHEDULED,
  AppointmentStatus.CONFIRMED,
];

async function checkAppointmentConflicts(
  tx: Prisma.TransactionClient,
  params: {
    assessorId: string;
    centreId: string;
    workerProfileId: string;
    startTime: Date;
    endTime: Date;
    excludeAppointmentId?: string;
  }
) {
  const baseWhere: Prisma.AssessmentAppointmentWhereInput = {
    status: { in: ACTIVE_APPOINTMENT_STATUSES },
    ...(params.excludeAppointmentId ? { id: { not: params.excludeAppointmentId } } : {}),
    AND: [
      { startTime: { lt: params.endTime } },
      { endTime: { gt: params.startTime } },
    ],
  };

  const [assessorConflict, centreConflict, workerConflict] = await Promise.all([
    tx.assessmentAppointment.findFirst({
      where: { ...baseWhere, assessorId: params.assessorId },
      include: { workerProfile: { include: { user: { select: { fullName: true } } } } },
    }),
    tx.assessmentAppointment.findFirst({
      where: { ...baseWhere, centreId: params.centreId },
      include: { centre: { select: { name: true } } },
    }),
    tx.assessmentAppointment.findFirst({
      where: { ...baseWhere, workerProfileId: params.workerProfileId },
    }),
  ]);

  if (assessorConflict) {
    throw new AppError(
      409,
      `Assessor already has an overlapping appointment (${assessorConflict.workerProfile.user.fullName}) during this time slot.`,
      'ASSESSOR_CONFLICT'
    );
  }
  if (centreConflict) {
    throw new AppError(
      409,
      `Assessment centre "${centreConflict.centre.name}" already has an overlapping slot booked.`,
      'CENTRE_CONFLICT'
    );
  }
  if (workerConflict) {
    throw new AppError(
      409,
      'This worker already has another assessment appointment scheduled during this time slot.',
      'WORKER_CONFLICT'
    );
  }
}

// ── Applications Queue ────────────────────────────────────────────────────
adminRouter.get(
  '/applications',
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
    const categorySlug = typeof req.query.categorySlug === 'string' && req.query.categorySlug ? req.query.categorySlug : undefined;
    const skillId = typeof req.query.skillId === 'string' && req.query.skillId ? req.query.skillId : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));

    const where: Prisma.WorkerSkillApplicationWhereInput = {
      ...(status ? { status: status as ApplicationStatus } : {}),
      ...(skillId ? { skillId } : {}),
      ...(categorySlug ? { skill: { category: { slug: categorySlug } } } : {}),
      ...(search
        ? {
            OR: [
              { applicationCode: { contains: search, mode: 'insensitive' } },
              { workerProfile: { user: { fullName: { contains: search, mode: 'insensitive' } } } },
              { workerProfile: { user: { email: { contains: search, mode: 'insensitive' } } } },
              { workerProfile: { user: { phone: { contains: search, mode: 'insensitive' } } } },
              { skill: { name: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [total, applications] = await Promise.all([
      prisma.workerSkillApplication.count({ where }),
      prisma.workerSkillApplication.findMany({
        where,
        include: {
          skill: { include: { category: true } },
          workerProfile: {
            include: {
              user: { select: { id: true, fullName: true, email: true, phone: true, city: true, accountStatus: true } },
              approvedSkills: { include: { skill: true } },
            },
          },
          appointments: {
            include: { centre: true, assessor: { select: { id: true, fullName: true } } },
            orderBy: { createdAt: 'desc' },
          },
          assessmentResults: {
            orderBy: { attemptNumber: 'desc' },
          },
        },
        orderBy: { submittedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    res.json({
      applications,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  })
);

adminRouter.get(
  '/applications/:id',
  asyncHandler(async (req, res) => {
    const application = await prisma.workerSkillApplication.findUnique({
      where: { id: String(req.params.id) },
      include: {
        skill: { include: { category: true } },
        workerProfile: {
          include: {
            user: { select: { id: true, fullName: true, email: true, phone: true, city: true, address: true, createdAt: true } },
            approvedSkills: { include: { skill: true } },
            levelHistory: { include: { skill: true }, orderBy: { createdAt: 'desc' } },
          },
        },
        appointments: {
          include: { centre: true, assessor: { select: { id: true, fullName: true } } },
          orderBy: { createdAt: 'desc' },
        },
        assessmentResults: {
          include: { assessor: { select: { id: true, fullName: true } } },
          orderBy: { attemptNumber: 'desc' },
        },
      },
    });

    if (!application) {
      throw new AppError(404, 'Application not found', 'NOT_FOUND');
    }

    res.json({ application });
  })
);

const reviewApplicationSchema = z.object({
  status: z.enum(['UNDER_REVIEW', 'INFO_REQUESTED', 'APPROVED_FOR_ASSESSMENT', 'REJECTED']),
  adminInstructions: z.string().trim().max(1000).optional(),
  infoRequestMessage: z.string().trim().max(1000).optional(),
  rejectionReason: z.string().trim().max(1000).optional(),
});

adminRouter.patch(
  '/applications/:id/review',
  asyncHandler(async (req, res) => {
    const data = reviewApplicationSchema.parse(req.body);
    const appId = String(req.params.id);

    const existing = await prisma.workerSkillApplication.findUnique({
      where: { id: appId },
      include: { workerProfile: true, skill: true },
    });

    if (!existing) {
      throw new AppError(404, 'Application not found', 'NOT_FOUND');
    }

    const nextStatus = data.status as ApplicationStatus;
    assertValidApplicationTransition(existing.status, nextStatus);

    if (nextStatus === ApplicationStatus.INFO_REQUESTED && !data.infoRequestMessage) {
      throw new AppError(400, 'Please specify what additional information is requested', 'MISSING_INFO_REQUEST');
    }
    if (nextStatus === ApplicationStatus.REJECTED && !data.rejectionReason) {
      throw new AppError(400, 'Rejection reason is required', 'MISSING_REJECTION_REASON');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const app = await tx.workerSkillApplication.update({
        where: { id: appId },
        data: {
          status: nextStatus,
          reviewedById: req.auth!.userId,
          reviewedAt: new Date(),
          ...(data.adminInstructions !== undefined ? { adminInstructions: data.adminInstructions } : {}),
          ...(data.infoRequestMessage !== undefined ? { infoRequestMessage: data.infoRequestMessage } : {}),
          ...(data.rejectionReason !== undefined ? { rejectionReason: data.rejectionReason } : {}),
        },
        include: { skill: { include: { category: true } } },
      });

      await recordAdminAudit(
        {
          adminId: req.auth!.userId,
          action: `APPLICATION_${nextStatus}`,
          targetType: 'WorkerSkillApplication',
          targetId: app.id,
          previousState: { status: existing.status },
          newState: { status: nextStatus },
          note: data.rejectionReason || data.infoRequestMessage || data.adminInstructions,
        },
        tx
      );

      let notifTitle = 'Application Status Updated';
      let notifMsg = `Your application for ${existing.skill.name} is now ${nextStatus.replace(/_/g, ' ')}.`;
      if (nextStatus === ApplicationStatus.INFO_REQUESTED) {
        notifTitle = 'Additional Information Requested';
        notifMsg = `Admin requested info for ${existing.skill.name}: ${data.infoRequestMessage}`;
      } else if (nextStatus === ApplicationStatus.APPROVED_FOR_ASSESSMENT) {
        notifTitle = 'Approved for Practical Assessment';
        notifMsg = `Your application for ${existing.skill.name} is approved for practical assessment. An appointment will be scheduled shortly.`;
      } else if (nextStatus === ApplicationStatus.REJECTED) {
        notifTitle = 'Skill Application Rejected';
        notifMsg = `Your application for ${existing.skill.name} was rejected. Reason: ${data.rejectionReason}`;
      }

      await createNotification(
        {
          userId: existing.workerProfile.userId,
          type: `APPLICATION_${nextStatus}`,
          title: notifTitle,
          message: notifMsg,
          metadata: { applicationId: app.id, skillId: existing.skillId },
        },
        tx
      );

      return app;
    });

    res.json({ application: updated });
  })
);

// ── Assessment Appointments ───────────────────────────────────────────────
adminRouter.get(
  '/appointments',
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
    const centreId = typeof req.query.centreId === 'string' && req.query.centreId ? req.query.centreId : undefined;
    const assessorId = typeof req.query.assessorId === 'string' && req.query.assessorId ? req.query.assessorId : undefined;

    const appointments = await prisma.assessmentAppointment.findMany({
      where: {
        ...(status ? { status: status as AppointmentStatus } : {}),
        ...(centreId ? { centreId } : {}),
        ...(assessorId ? { assessorId } : {}),
      },
      include: {
        skill: { include: { category: true } },
        centre: true,
        assessor: { select: { id: true, fullName: true, email: true } },
        workerProfile: {
          include: {
            user: { select: { id: true, fullName: true, email: true, phone: true, city: true } },
          },
        },
        application: { select: { id: true, applicationCode: true, status: true } },
        assessmentResult: true,
      },
      orderBy: { startTime: 'asc' },
    });

    res.json({ appointments });
  })
);

const scheduleAppointmentSchema = z.object({
  applicationId: z.string().uuid(),
  centreId: z.string().uuid(),
  assessorId: z.string().uuid().optional(),
  startTime: z.string().datetime(),
  endTime: z.string().datetime(),
  instructions: z.string().trim().max(1000).optional(),
});

adminRouter.post(
  '/appointments',
  asyncHandler(async (req, res) => {
    const data = scheduleAppointmentSchema.parse(req.body);
    const startTime = new Date(data.startTime);
    const endTime = new Date(data.endTime);

    if (endTime <= startTime) {
      throw new AppError(400, 'End time must be after start time', 'INVALID_TIME_RANGE');
    }

    const assessorId = data.assessorId || req.auth!.userId;

    const appointment = await prisma.$transaction(async (tx) => {
      const app = await tx.workerSkillApplication.findUnique({
        where: { id: data.applicationId },
        include: { workerProfile: true, skill: true },
      });

      if (!app) {
        throw new AppError(404, 'Skill application not found', 'NOT_FOUND');
      }

      if (
        app.status !== ApplicationStatus.APPROVED_FOR_ASSESSMENT &&
        app.status !== ApplicationStatus.RETEST_REQUIRED
      ) {
        throw new AppError(
          400,
          `Application must be APPROVED_FOR_ASSESSMENT or RETEST_REQUIRED before scheduling (current: ${app.status})`,
          'INVALID_APPLICATION_STATE'
        );
      }

      const [centre, assessor] = await Promise.all([
        tx.assessmentCentre.findUnique({ where: { id: data.centreId } }),
        tx.user.findFirst({ where: { id: assessorId, role: UserRole.ADMIN } }),
      ]);
      if (!centre) throw new AppError(404, 'Assessment centre not found', 'CENTRE_NOT_FOUND');
      if (!assessor) throw new AppError(404, 'Assessor admin user not found', 'ASSESSOR_NOT_FOUND');

      await checkAppointmentConflicts(tx, {
        assessorId,
        centreId: data.centreId,
        workerProfileId: app.workerProfileId,
        startTime,
        endTime,
      });

      const created = await tx.assessmentAppointment.create({
        data: {
          applicationId: app.id,
          workerProfileId: app.workerProfileId,
          skillId: app.skillId,
          centreId: data.centreId,
          assessorId,
          scheduledDate: new Date(startTime.toISOString().slice(0, 10)),
          startTime,
          endTime,
          status: AppointmentStatus.SCHEDULED,
          instructions: data.instructions,
          createdById: req.auth!.userId,
        },
        include: {
          centre: true,
          skill: true,
          assessor: { select: { id: true, fullName: true } },
        },
      });

      await tx.workerSkillApplication.update({
        where: { id: app.id },
        data: { status: ApplicationStatus.ASSESSMENT_SCHEDULED },
      });

      await recordAdminAudit(
        {
          adminId: req.auth!.userId,
          action: 'APPOINTMENT_SCHEDULED',
          targetType: 'AssessmentAppointment',
          targetId: created.id,
          newState: {
            applicationId: app.id,
            centreId: data.centreId,
            assessorId,
            startTime: startTime.toISOString(),
            endTime: endTime.toISOString(),
          },
          note: data.instructions,
        },
        tx
      );

      await createNotification(
        {
          userId: app.workerProfile.userId,
          type: 'ASSESSMENT_SCHEDULED',
          title: 'Practical Assessment Scheduled',
          message: `Your practical assessment for ${app.skill.name} is scheduled at ${centre.name} on ${startTime.toLocaleString('en-IN')}.`,
          metadata: { appointmentId: created.id, applicationId: app.id },
        },
        tx
      );

      return created;
    });

    res.status(201).json({ appointment });
  })
);

const rescheduleSchema = z.object({
  centreId: z.string().uuid().optional(),
  assessorId: z.string().uuid().optional(),
  startTime: z.string().datetime(),
  endTime: z.string().datetime(),
  reason: z.string().trim().min(3, 'Reschedule reason is required').max(500),
  instructions: z.string().trim().max(1000).optional(),
});

adminRouter.patch(
  '/appointments/:id/reschedule',
  asyncHandler(async (req, res) => {
    const data = rescheduleSchema.parse(req.body);
    const apptId = String(req.params.id);
    const startTime = new Date(data.startTime);
    const endTime = new Date(data.endTime);

    if (endTime <= startTime) {
      throw new AppError(400, 'End time must be after start time', 'INVALID_TIME_RANGE');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.assessmentAppointment.findUnique({
        where: { id: apptId },
        include: { workerProfile: true, skill: true, centre: true },
      });
      if (!existing) throw new AppError(404, 'Appointment not found', 'NOT_FOUND');

      assertValidAppointmentTransition(existing.status, AppointmentStatus.RESCHEDULED);

      const nextCentreId = data.centreId || existing.centreId;
      const nextAssessorId = data.assessorId || existing.assessorId;

      await checkAppointmentConflicts(tx, {
        assessorId: nextAssessorId,
        centreId: nextCentreId,
        workerProfileId: existing.workerProfileId,
        startTime,
        endTime,
        excludeAppointmentId: existing.id,
      });

      const prevHistory = Array.isArray(existing.rescheduleHistory) ? existing.rescheduleHistory : [];
      const nextHistory = [
        ...prevHistory,
        {
          previousStartTime: existing.startTime.toISOString(),
          previousEndTime: existing.endTime.toISOString(),
          previousCentreId: existing.centreId,
          reason: data.reason,
          rescheduledAt: new Date().toISOString(),
          rescheduledById: req.auth!.userId,
        },
      ];

      const appt = await tx.assessmentAppointment.update({
        where: { id: apptId },
        data: {
          centreId: nextCentreId,
          assessorId: nextAssessorId,
          scheduledDate: new Date(startTime.toISOString().slice(0, 10)),
          startTime,
          endTime,
          status: AppointmentStatus.RESCHEDULED,
          rescheduleCount: existing.rescheduleCount + 1,
          rescheduleHistory: nextHistory as Prisma.InputJsonValue,
          ...(data.instructions !== undefined ? { instructions: data.instructions } : {}),
        },
        include: { centre: true, skill: true, assessor: { select: { id: true, fullName: true } } },
      });

      await recordAdminAudit(
        {
          adminId: req.auth!.userId,
          action: 'APPOINTMENT_RESCHEDULED',
          targetType: 'AssessmentAppointment',
          targetId: appt.id,
          previousState: { startTime: existing.startTime, endTime: existing.endTime },
          newState: { startTime, endTime },
          note: data.reason,
        },
        tx
      );

      await createNotification(
        {
          userId: existing.workerProfile.userId,
          type: 'APPOINTMENT_RESCHEDULED',
          title: 'Assessment Appointment Rescheduled',
          message: `Your ${existing.skill.name} assessment was rescheduled to ${startTime.toLocaleString('en-IN')} at ${appt.centre.name}. Reason: ${data.reason}`,
          metadata: { appointmentId: appt.id },
        },
        tx
      );

      return appt;
    });

    res.json({ appointment: updated });
  })
);

const cancelSchema = z.object({
  reason: z.string().trim().min(3, 'Cancellation reason is required').max(500),
});

adminRouter.patch(
  '/appointments/:id/cancel',
  asyncHandler(async (req, res) => {
    const { reason } = cancelSchema.parse(req.body);
    const apptId = String(req.params.id);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.assessmentAppointment.findUnique({
        where: { id: apptId },
        include: { workerProfile: true, skill: true, application: true },
      });
      if (!existing) throw new AppError(404, 'Appointment not found', 'NOT_FOUND');

      assertValidAppointmentTransition(existing.status, AppointmentStatus.CANCELLED);

      const appt = await tx.assessmentAppointment.update({
        where: { id: apptId },
        data: {
          status: AppointmentStatus.CANCELLED,
          cancellationReason: reason,
        },
      });

      if (existing.application.status === ApplicationStatus.ASSESSMENT_SCHEDULED) {
        await tx.workerSkillApplication.update({
          where: { id: existing.applicationId },
          data: { status: ApplicationStatus.APPROVED_FOR_ASSESSMENT },
        });
      }

      await recordAdminAudit(
        {
          adminId: req.auth!.userId,
          action: 'APPOINTMENT_CANCELLED',
          targetType: 'AssessmentAppointment',
          targetId: appt.id,
          previousState: { status: existing.status },
          newState: { status: AppointmentStatus.CANCELLED },
          note: reason,
        },
        tx
      );

      await createNotification(
        {
          userId: existing.workerProfile.userId,
          type: 'APPOINTMENT_CANCELLED',
          title: 'Assessment Appointment Cancelled',
          message: `Your ${existing.skill.name} assessment appointment was cancelled. Reason: ${reason}`,
          metadata: { appointmentId: appt.id },
        },
        tx
      );

      return appt;
    });

    res.json({ appointment: updated });
  })
);

const attendanceSchema = z.object({
  attendanceStatus: z.enum(['PRESENT', 'ABSENT', 'NO_SHOW']),
});

adminRouter.patch(
  '/appointments/:id/attendance',
  asyncHandler(async (req, res) => {
    const { attendanceStatus } = attendanceSchema.parse(req.body);
    const apptId = String(req.params.id);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.assessmentAppointment.findUnique({
        where: { id: apptId },
        include: { workerProfile: true, skill: true },
      });
      if (!existing) throw new AppError(404, 'Appointment not found', 'NOT_FOUND');

      const nextStatus =
        attendanceStatus === 'NO_SHOW' ? AppointmentStatus.NO_SHOW : existing.status;

      const appt = await tx.assessmentAppointment.update({
        where: { id: apptId },
        data: {
          attendanceStatus: attendanceStatus as AttendanceStatus,
          attendanceMarkedAt: new Date(),
          status: nextStatus,
        },
      });

      if (attendanceStatus === 'NO_SHOW') {
        await tx.workerSkillApplication.update({
          where: { id: existing.applicationId },
          data: { status: ApplicationStatus.RETEST_REQUIRED },
        });

        await createNotification(
          {
            userId: existing.workerProfile.userId,
            type: 'ASSESSMENT_NO_SHOW',
            title: 'Marked No-Show for Assessment',
            message: `You were marked as no-show for your ${existing.skill.name} practical assessment. A retest slot is required.`,
            metadata: { appointmentId: appt.id },
          },
          tx
        );
      }

      await recordAdminAudit(
        {
          adminId: req.auth!.userId,
          action: `ATTENDANCE_${attendanceStatus}`,
          targetType: 'AssessmentAppointment',
          targetId: appt.id,
          newState: { attendanceStatus },
        },
        tx
      );

      return appt;
    });

    res.json({ appointment: updated });
  })
);

// ── Practical Assessment Result Recording ─────────────────────────────────
const recordAssessmentSchema = z.object({
  applicationId: z.string().uuid(),
  appointmentId: z.string().uuid().optional(),
  attendance: z.enum(['PRESENT', 'ABSENT', 'NO_SHOW']).default('PRESENT'),
  practicalObservations: z.string().trim().min(5, 'Practical observations are required').max(2000),
  safetyScore: z.number().int().min(0).max(100),
  qualityScore: z.number().int().min(0).max(100),
  technicalScore: z.number().int().min(0).max(100),
  skillCriteriaScores: z.record(z.string(), z.number().min(0).max(10)).optional(),
  outcome: z.enum(['PASS', 'FAIL', 'NEEDS_IMPROVEMENT', 'RETEST_REQUIRED']),
  assignedLevel: z.enum(['ROOKIE', 'JUNIOR', 'SENIOR']).optional().nullable(),
  approvalDecision: z.enum(['APPROVED', 'REJECTED', 'RETEST_REQUIRED', 'TRAINING_REQUIRED']),
  trainingRequired: z.boolean().default(false),
  trainingNotes: z.string().trim().max(1000).optional(),
  retestRequired: z.boolean().default(false),
  adminNotes: z.string().trim().max(1000).optional(),
});

adminRouter.post(
  '/assessments',
  asyncHandler(async (req, res) => {
    const data = recordAssessmentSchema.parse(req.body);

    if (
      (data.approvalDecision === 'APPROVED' || data.approvalDecision === 'TRAINING_REQUIRED') &&
      !data.assignedLevel
    ) {
      throw new AppError(400, 'Assigned worker level is required when approving or assigning training', 'MISSING_LEVEL');
    }

    const result = await prisma.$transaction(async (tx) => {
      const app = await tx.workerSkillApplication.findUnique({
        where: { id: data.applicationId },
        include: { workerProfile: true, skill: { include: { category: true } } },
      });
      if (!app) throw new AppError(404, 'Skill application not found', 'NOT_FOUND');

      if (data.appointmentId) {
        const appt = await tx.assessmentAppointment.findFirst({
          where: { id: data.appointmentId, applicationId: app.id },
        });
        if (!appt) throw new AppError(404, 'Linked appointment not found', 'APPOINTMENT_NOT_FOUND');

        await tx.assessmentAppointment.update({
          where: { id: appt.id },
          data: {
            status: AppointmentStatus.COMPLETED,
            attendanceStatus: data.attendance as AttendanceStatus,
            attendanceMarkedAt: appt.attendanceMarkedAt || new Date(),
          },
        });
      }

      const previousAttempts = await tx.assessmentResult.count({
        where: { applicationId: app.id },
      });

      const createdResult = await tx.assessmentResult.create({
        data: {
          applicationId: app.id,
          appointmentId: data.appointmentId ?? null,
          workerProfileId: app.workerProfileId,
          skillId: app.skillId,
          assessorId: req.auth!.userId,
          attendance: data.attendance as AttendanceStatus,
          practicalObservations: data.practicalObservations,
          safetyScore: data.safetyScore,
          qualityScore: data.qualityScore,
          technicalScore: data.technicalScore,
          skillCriteriaScores: data.skillCriteriaScores ?? undefined,
          outcome: data.outcome as AssessmentOutcome,
          assignedLevel: data.assignedLevel ? (data.assignedLevel as WorkerLevel) : null,
          approvalDecision: data.approvalDecision as ApprovalDecision,
          trainingRequired: data.trainingRequired || data.assignedLevel === 'ROOKIE',
          trainingNotes: data.trainingNotes,
          retestRequired: data.retestRequired || data.approvalDecision === 'RETEST_REQUIRED',
          adminNotes: data.adminNotes,
          attemptNumber: previousAttempts + 1,
        },
        include: { skill: true },
      });

      let nextAppStatus: ApplicationStatus;
      if (data.approvalDecision === 'APPROVED' || data.approvalDecision === 'TRAINING_REQUIRED') {
        nextAppStatus = ApplicationStatus.APPROVED;
      } else if (data.approvalDecision === 'RETEST_REQUIRED') {
        nextAppStatus = ApplicationStatus.RETEST_REQUIRED;
      } else {
        nextAppStatus = ApplicationStatus.REJECTED;
      }

      await tx.workerSkillApplication.update({
        where: { id: app.id },
        data: {
          status: nextAppStatus,
          reviewedById: req.auth!.userId,
          reviewedAt: new Date(),
          ...(nextAppStatus === ApplicationStatus.REJECTED && data.adminNotes
            ? { rejectionReason: data.adminNotes }
            : {}),
        },
      });

      if (
        (data.approvalDecision === 'APPROVED' || data.approvalDecision === 'TRAINING_REQUIRED') &&
        data.assignedLevel
      ) {
        const level = data.assignedLevel as WorkerLevel;
        const existingApproved = await tx.workerApprovedSkill.findUnique({
          where: {
            workerProfileId_skillId: {
              workerProfileId: app.workerProfileId,
              skillId: app.skillId,
            },
          },
        });

        await tx.workerApprovedSkill.upsert({
          where: {
            workerProfileId_skillId: {
              workerProfileId: app.workerProfileId,
              skillId: app.skillId,
            },
          },
          update: {
            currentLevel: level,
            approvalStatus: SkillApprovalStatus.ACTIVE,
            supervisedJobsRequired: level === WorkerLevel.JUNIOR ? 20 : 0,
            trainingCompleted: level === WorkerLevel.SENIOR,
            approvedById: req.auth!.userId,
            approvedAt: new Date(),
          },
          create: {
            workerProfileId: app.workerProfileId,
            skillId: app.skillId,
            applicationId: app.id,
            currentLevel: level,
            approvalStatus: SkillApprovalStatus.ACTIVE,
            supervisedJobsRequired: level === WorkerLevel.JUNIOR ? 20 : 0,
            supervisedJobsCompleted: 0,
            trainingCompleted: level === WorkerLevel.SENIOR,
            approvedById: req.auth!.userId,
          },
        });

        await tx.workerLevelHistory.create({
          data: {
            workerProfileId: app.workerProfileId,
            skillId: app.skillId,
            previousLevel: existingApproved?.currentLevel ?? null,
            newLevel: level,
            reason: `Practical assessment #${createdResult.attemptNumber} (${data.outcome})`,
            changedById: req.auth!.userId,
            assessmentResultId: createdResult.id,
          },
        });

        await tx.workerProfile.update({
          where: { id: app.workerProfileId },
          data: { isApprovedWorker: true, qrActive: true },
        });

        if (level === WorkerLevel.ROOKIE || data.trainingRequired) {
          const defaultModules = [
            { moduleCode: 'safety-101', moduleTitle: 'Safety Basics for On-site Jobs', categorySlug: 'core' },
            { moduleCode: 'customer-comm', moduleTitle: 'Customer Communication and Etiquette', categorySlug: 'soft-skills' },
            {
              moduleCode: `skill-${app.skill.slug}`,
              moduleTitle: `${app.skill.name} Practical Standards`,
              categorySlug: app.skill.category.slug,
            },
          ];

          for (const mod of defaultModules) {
            await tx.workerTrainingProgress.upsert({
              where: {
                workerProfileId_moduleCode: {
                  workerProfileId: app.workerProfileId,
                  moduleCode: mod.moduleCode,
                },
              },
              update: {},
              create: {
                workerProfileId: app.workerProfileId,
                skillId: app.skillId,
                moduleCode: mod.moduleCode,
                moduleTitle: mod.moduleTitle,
                categorySlug: mod.categorySlug,
                status: TrainingStatus.ASSIGNED,
                assignedById: req.auth!.userId,
              },
            });
          }

          if (app.skill.isTrainingAvailable && app.skill.trainingDays > 0) {
            const activeEnroll = await tx.rookieTrainingEnrollment.findFirst({
              where: {
                workerProfileId: app.workerProfileId,
                status: {
                  in: [
                    TrainingEnrollmentStatus.REQUESTED,
                    TrainingEnrollmentStatus.APPROVED_SCHEDULED,
                    TrainingEnrollmentStatus.IN_TRAINING,
                  ],
                },
              },
            });
            if (!activeEnroll) {
              const enrollCount = await tx.rookieTrainingEnrollment.count();
              await tx.rookieTrainingEnrollment.create({
                data: {
                  enrollmentCode: `TRN-${3001 + enrollCount + Math.floor(Math.random() * 90)}`,
                  workerProfileId: app.workerProfileId,
                  skillId: app.skillId,
                  status: TrainingEnrollmentStatus.REQUESTED,
                  requestNotes: data.trainingNotes || 'Auto-enrolled from Rookie practical assessment',
                  baseDays: app.skill.trainingDays,
                  minAttendancePct: app.skill.minAttendancePct,
                },
              });
            }
          }

          await createNotification(
            {
              userId: app.workerProfile.userId,
              type: 'TRAINING_ASSIGNED',
              title: 'Training Modules Assigned',
              message: `Training modules have been assigned for ${app.skill.name}. Your City/Centre Manager will schedule your training slot.`,
              metadata: { skillId: app.skillId },
            },
            tx
          );

          if (level === WorkerLevel.ROOKIE && app.skill.isTrainingAvailable && app.skill.trainingDays > 0) {
            await notifyCityManagersForRookie({
              city: app.workerProfile.city,
              title: `New Rookie Assigned for Training: ${app.skill.name}`,
              message: `Worker ${app.workerProfile.workerCode} was placed at ROOKIE level and needs a centre training schedule.`,
              metadata: { skillId: app.skillId, workerProfileId: app.workerProfileId },
            });
          }
        }
      }

      await recordAdminAudit(
        {
          adminId: req.auth!.userId,
          action: 'ASSESSMENT_RECORDED',
          targetType: 'AssessmentResult',
          targetId: createdResult.id,
          newState: {
            applicationId: app.id,
            outcome: data.outcome,
            assignedLevel: data.assignedLevel,
            approvalDecision: data.approvalDecision,
            attemptNumber: createdResult.attemptNumber,
          },
          note: data.adminNotes,
        },
        tx
      );

      await createNotification(
        {
          userId: app.workerProfile.userId,
          type: 'ASSESSMENT_RESULT_PUBLISHED',
          title: `Assessment Result: ${app.skill.name}`,
          message:
            data.approvalDecision === 'APPROVED' || data.approvalDecision === 'TRAINING_REQUIRED'
              ? `Result published for ${app.skill.name}: ${data.outcome}. Assigned level: ${data.assignedLevel}.`
              : data.approvalDecision === 'RETEST_REQUIRED'
              ? `Retest requested for ${app.skill.name}. Check your application notes for details.`
              : `Your assessment for ${app.skill.name} was not approved (${data.outcome}).`,
          metadata: { resultId: createdResult.id, applicationId: app.id },
        },
        tx
      );

      return createdResult;
    });

    res.status(201).json({ result });
  })
);

// ── Worker Management & Progression ───────────────────────────────────────
adminRouter.get(
  '/workers',
  asyncHandler(async (_req, res) => {
    const workers = await prisma.workerProfile.findMany({
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true, city: true, avatarUrl: true, accountStatus: true, createdAt: true } },
        approvedSkills: { include: { skill: { include: { category: true } } } },
        skillApplications: { include: { skill: true } },
        trainingProgress: true,
        levelHistory: { include: { skill: true }, orderBy: { createdAt: 'desc' }, take: 5 },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({
      workers: workers.map((w) => ({
        ...w,
        encryptedQrPayload:
          (w.isApprovedWorker || w.approvedSkills.length > 0) && w.qrActive && w.qrToken
            ? encryptWorkerIdQr({
                wid: w.id,
                code: w.workerCode,
                qrt: w.qrToken,
              })
            : null,
      })),
    });
  })
);

adminRouter.get(
  '/workers/:id',
  asyncHandler(async (req, res) => {
    const worker = await prisma.workerProfile.findUnique({
      where: { id: String(req.params.id) },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true, city: true, address: true, accountStatus: true, createdAt: true } },
        approvedSkills: { include: { skill: { include: { category: true } } } },
        skillApplications: {
          include: {
            skill: { include: { category: true } },
            appointments: { include: { centre: true } },
            assessmentResults: { orderBy: { attemptNumber: 'desc' } },
          },
          orderBy: { submittedAt: 'desc' },
        },
        trainingProgress: { include: { skill: true } },
        levelHistory: { include: { skill: true }, orderBy: { createdAt: 'desc' } },
      },
    });
    if (!worker) throw new AppError(404, 'Worker not found', 'NOT_FOUND');
    res.json({ worker });
  })
);

const progressionSchema = z.object({
  skillId: z.string().uuid(),
  newLevel: z.enum(['ROOKIE', 'JUNIOR', 'SENIOR']),
  supervisedJobsCompleted: z.number().int().min(0).optional(),
  trainingCompleted: z.boolean().optional(),
  reason: z.string().trim().min(3).max(500),
});

adminRouter.patch(
  '/workers/:id/progression',
  asyncHandler(async (req, res) => {
    const data = progressionSchema.parse(req.body);
    const workerProfileId = String(req.params.id);

    const updated = await prisma.$transaction(async (tx) => {
      const approved = await tx.workerApprovedSkill.findUnique({
        where: { workerProfileId_skillId: { workerProfileId, skillId: data.skillId } },
        include: { workerProfile: true, skill: true },
      });
      if (!approved) {
        throw new AppError(404, 'Approved skill record not found for this worker', 'NOT_FOUND');
      }

      const nextLevel = data.newLevel as WorkerLevel;
      const skill = await tx.workerApprovedSkill.update({
        where: { id: approved.id },
        data: {
          currentLevel: nextLevel,
          ...(data.supervisedJobsCompleted !== undefined ? { supervisedJobsCompleted: data.supervisedJobsCompleted } : {}),
          ...(data.trainingCompleted !== undefined ? { trainingCompleted: data.trainingCompleted } : {}),
          ...(nextLevel === WorkerLevel.JUNIOR && approved.supervisedJobsRequired < 20 ? { supervisedJobsRequired: 20 } : {}),
        },
      });

      if (approved.currentLevel !== nextLevel) {
        await tx.workerLevelHistory.create({
          data: {
            workerProfileId,
            skillId: data.skillId,
            previousLevel: approved.currentLevel,
            newLevel: nextLevel,
            reason: data.reason,
            changedById: req.auth!.userId,
          },
        });

        await createNotification(
          {
            userId: approved.workerProfile.userId,
            type: 'WORKER_LEVEL_UPDATED',
            title: `Worker Level Updated: ${approved.skill.name}`,
            message: `Your level for ${approved.skill.name} was updated from ${approved.currentLevel} to ${nextLevel}.`,
            metadata: { skillId: data.skillId, newLevel: nextLevel },
          },
          tx
        );
      }

      await recordAdminAudit(
        {
          adminId: req.auth!.userId,
          action: 'WORKER_PROGRESSION_UPDATED',
          targetType: 'WorkerApprovedSkill',
          targetId: approved.id,
          previousState: { currentLevel: approved.currentLevel },
          newState: { currentLevel: nextLevel },
          note: data.reason,
        },
        tx
      );

      return skill;
    });

    res.json({ approvedSkill: updated });
  })
);

adminRouter.patch(
  '/workers/:id/qr',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      action: z.enum(['regenerate', 'toggle']),
    });
    const { action } = schema.parse(req.body);
    const worker = await prisma.workerProfile.findUnique({ where: { id: String(req.params.id) } });
    if (!worker) throw new AppError(404, 'Worker not found', 'NOT_FOUND');

    const updated = await prisma.workerProfile.update({
      where: { id: worker.id },
      data:
        action === 'regenerate'
          ? { qrToken: `SCQR-${crypto.randomBytes(5).toString('hex').toUpperCase()}`, qrActive: true }
          : { qrActive: !worker.qrActive },
    });

    await recordAdminAudit({
      adminId: req.auth!.userId,
      action: action === 'regenerate' ? 'QR_REGENERATED' : 'QR_TOGGLED',
      targetType: 'WorkerProfile',
      targetId: worker.id,
      newState: { qrActive: updated.qrActive },
    });

    res.json({ worker: updated });
  })
);

adminRouter.get(
  '/assessors',
  asyncHandler(async (_req, res) => {
    const assessors = await prisma.user.findMany({
      where: { role: UserRole.ADMIN },
      select: { id: true, fullName: true, email: true, city: true },
      orderBy: { fullName: 'asc' },
    });
    res.json({ assessors });
  })
);

adminRouter.get(
  '/audit-logs',
  asyncHandler(async (_req, res) => {
    const logs = await prisma.adminAuditLog.findMany({
      include: { admin: { select: { id: true, fullName: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ logs });
  })
);

adminRouter.get(
  '/notifications',
  asyncHandler(async (req, res) => {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.auth!.userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json({ notifications });
  })
);

adminRouter.patch(
  '/notifications/:id/read',
  asyncHandler(async (req, res) => {
    const notif = await prisma.notification.findFirst({
      where: { id: String(req.params.id), userId: req.auth!.userId },
    });
    if (!notif) throw new AppError(404, 'Notification not found', 'NOT_FOUND');
    const updated = await prisma.notification.update({
      where: { id: notif.id },
      data: { isRead: true, readAt: new Date() },
    });
    res.json({ notification: updated });
  })
);

// ── Bookings, Matching Diagnostics & Operational Controls ─────────────────
function withEmergencyMeta<T extends { subStatus?: string | null; workflowState?: unknown }>(b: T) {
  const wf = (b.workflowState as Record<string, unknown> | null) || {};
  const isEmergency =
    b.subStatus === 'emergency_admin_dispatch' ||
    b.subStatus === 'emergency_dispatched' ||
    Boolean(wf.isEmergency);
  return {
    ...b,
    isEmergency,
    emergencyScenario: typeof wf.emergencyScenario === 'string' ? wf.emergencyScenario : null,
  };
}

adminRouter.get(
  '/bookings',
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
    const bookingMode = typeof req.query.bookingMode === 'string' && req.query.bookingMode ? req.query.bookingMode : undefined;
    const categorySlug = typeof req.query.categorySlug === 'string' && req.query.categorySlug ? req.query.categorySlug : undefined;
    const serviceSlug = typeof req.query.serviceSlug === 'string' && req.query.serviceSlug ? req.query.serviceSlug : undefined;
    const isEmergencyOnly = req.query.isEmergency === 'true';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const rawLimit = Number(req.query.limit);
    const take = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(100, Math.floor(rawLimit)) : 100;
    const isSummary = req.query.summary === '1';

    const where = {
      ...(status ? { status: status as BookingStatus } : {}),
      ...(bookingMode ? { bookingMode: bookingMode as BookingMode } : {}),
      ...(isEmergencyOnly ? { subStatus: { in: ['emergency_admin_dispatch', 'emergency_dispatched'] } } : {}),
      ...(categorySlug ? { category: { slug: categorySlug } } : {}),
      ...(serviceSlug ? { service: { slug: serviceSlug } } : {}),
      ...(search
        ? {
            OR: [
              { bookingCode: { contains: search, mode: 'insensitive' as const } },
              { service: { name: { contains: search, mode: 'insensitive' as const } } },
              { customer: { fullName: { contains: search, mode: 'insensitive' as const } } },
              { assignedWorker: { user: { fullName: { contains: search, mode: 'insensitive' as const } } } },
            ],
          }
        : {}),
    };

    if (isSummary) {
      const bookings = await prisma.booking.findMany({
        where,
        select: {
          id: true,
          bookingCode: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          service: { select: { id: true, name: true } },
          customer: { select: { id: true, fullName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take,
      });
      res.json({ bookings });
      return;
    }

    const bookings = await prisma.booking.findMany({
      where,
      include: {
        service: { select: { id: true, slug: true, name: true } },
        category: { select: { id: true, slug: true, name: true } },
        requiredSkill: { select: { id: true, name: true } },
        customer: { select: { id: true, fullName: true, email: true, phone: true } },
        assignedWorker: {
          include: { user: { select: { id: true, fullName: true, phone: true } } },
        },
        matchingSession: true,
        workerRequests: {
          include: {
            workerProfile: {
              include: { user: { select: { fullName: true } } },
            },
          },
        },
        payments: true,
      },
      orderBy: { createdAt: 'desc' },
      take,
    });

    res.json({ bookings: bookings.map(withEmergencyMeta) });
  })
);

adminRouter.get(
  '/bookings/:id',
  asyncHandler(async (req, res) => {
    const bookingId = String(req.params.id);
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        service: true,
        category: true,
        requiredSkill: true,
        customer: { select: { id: true, fullName: true, email: true, phone: true, city: true } },
        assignedWorker: {
          include: {
            user: { select: { id: true, fullName: true, email: true, phone: true } },
            approvedSkills: { include: { skill: true } },
          },
        },
        supervisedJunior: {
          include: { user: { select: { id: true, fullName: true } } },
        },
        matchingSession: true,
        workerRequests: {
          include: {
            workerProfile: {
              include: { user: { select: { id: true, fullName: true, phone: true } } },
            },
          },
          orderBy: { notifiedAt: 'asc' },
        },
        statusHistory: { orderBy: { createdAt: 'asc' } },
        quotations: { orderBy: { version: 'desc' } },
        proofs: { orderBy: { createdAt: 'asc' } },
        payments: { orderBy: { createdAt: 'desc' } },
        earningLedger: true,
        review: true,
        cancellation: true,
        complaints: true,
        otpRecord: {
          select: {
            attempts: true,
            maxAttempts: true,
            expiresAt: true,
            verifiedAt: true,
            lockedUntil: true,
          },
        },
      },
    });
    if (!booking) throw new AppError(404, 'Booking not found', 'BOOKING_NOT_FOUND');

    // Compute live diagnostic & dispatch roster with full live operational details
    const matchingCfg = await getMatchingConfig();
    const now = new Date();
    const allWorkers = await prisma.workerProfile.findMany({
      include: {
        user: { select: { id: true, fullName: true, phone: true, email: true, accountStatus: true } },
        approvedSkills: {
          include: { skill: { include: { category: { select: { id: true, name: true } } } } },
        },
      },
      take: 500,
    });

    const requestByWorkerId = new Map(booking.workerRequests.map((r) => [r.workerProfileId, r]));
    const workerDiagnostics = allWorkers
      .map((w) => {
        const reqRecord = requestByWorkerId.get(w.id);
        const evalRes = evaluateWorkerFastEligibility({
          worker: w,
          requiredSkillId: booking.requiredSkillId,
          targetLat: booking.latitude,
          targetLng: booking.longitude,
          maxRadiusKm: 15,
          now,
          requireLiveSocket: matchingCfg.requireLiveSocket !== false,
        });
        const exactSkill = w.approvedSkills.find(
          (s) => s.skillId === booking.requiredSkillId && s.approvalStatus === SkillApprovalStatus.ACTIVE
        );
        const categorySkill = w.approvedSkills.find(
          (s) => s.skill?.categoryId === booking.categoryId && s.approvalStatus === SkillApprovalStatus.ACTIVE
        );
        const rawDistKm =
          evalRes.distanceKm ??
          (w.latitude != null && w.longitude != null
            ? haversineDistanceKm(w.latitude, w.longitude, booking.latitude, booking.longitude)
            : null);
        const etaMin = rawDistKm != null ? Math.max(2, Math.round((rawDistKm / 24) * 60)) : null;

        return {
          workerProfileId: w.id,
          userId: w.user.id,
          workerCode: w.workerCode,
          fullName: w.user.fullName,
          phone: w.user.phone,
          email: w.user.email,
          city: w.city,
          accountStatus: w.user.accountStatus,
          dutyStatus: w.dutyStatus,
          isReadyToGo: w.isReadyToGo,
          isOccupied: w.isOccupied,
          activeFastBookingId: w.activeFastBookingId,
          socketConnected: w.socketConnected,
          locationPermissionState: w.locationPermissionState,
          locationUpdatedAt: w.locationUpdatedAt,
          latitude: w.latitude,
          longitude: w.longitude,
          etaMin,
          ratingAvg: w.ratingAvg,
          completedBookingsCount: w.completedBookingsCount,
          hasExactSkill: Boolean(exactSkill),
          hasCategorySkill: Boolean(categorySkill),
          matchedSkillName: exactSkill?.skill?.name || categorySkill?.skill?.name || null,
          requestStatus: reqRecord?.status ?? 'NOT_NOTIFIED',
          distanceKm: rawDistKm,
          skillLevel: exactSkill?.currentLevel || categorySkill?.currentLevel || evalRes.skillLevel || null,
          eligibleNow: evalRes.eligible,
          eligible: evalRes.eligible,
          reasons: evalRes.reasons,
        };
      })
      .sort((a, b) => {
        if (a.hasExactSkill !== b.hasExactSkill) return a.hasExactSkill ? -1 : 1;
        if (a.hasCategorySkill !== b.hasCategorySkill) return a.hasCategorySkill ? -1 : 1;
        if (a.isOccupied !== b.isOccupied) return a.isOccupied ? 1 : -1;
        if (a.dutyStatus === 'online' && b.dutyStatus !== 'online') return -1;
        if (b.dutyStatus === 'online' && a.dutyStatus !== 'online') return 1;
        const da = a.distanceKm ?? 9999;
        const db = b.distanceKm ?? 9999;
        return da - db;
      });

    res.json({ booking: withEmergencyMeta(booking), workerDiagnostics });
  })
);

adminRouter.post(
  '/bookings/:id/dispatch-worker',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      workerProfileId: z.string().uuid(),
      forceAssign: z.boolean().optional(),
      adminNote: z.string().trim().max(300).optional(),
    });
    const body = schema.parse(req.body);
    const updated = await adminDispatchEmergencyWorker({
      adminId: req.auth!.userId,
      bookingId: String(req.params.id),
      workerProfileId: body.workerProfileId,
      forceAssign: body.forceAssign,
      adminNote: body.adminNote,
    });
    await recordAdminAudit({
      adminId: req.auth!.userId,
      action: 'ADMIN_DIRECT_WORKER_DISPATCH',
      targetType: 'Booking',
      targetId: updated.id,
      newState: {
        assignedWorkerId: body.workerProfileId,
        forceAssign: Boolean(body.forceAssign),
        subStatus: updated.subStatus,
      },
    });
    res.json({ booking: withEmergencyMeta(updated) });
  })
);

adminRouter.post(
  '/bookings/:id/pair-junior',
  asyncHandler(async (req, res) => {
    const schema = z.object({ juniorWorkerProfileId: z.string().uuid() });
    const { juniorWorkerProfileId } = schema.parse(req.body);
    const updated = await pairSupervisedJunior({
      adminId: req.auth!.userId,
      bookingId: String(req.params.id),
      juniorWorkerProfileId,
    });
    await recordAdminAudit({
      adminId: req.auth!.userId,
      action: 'BOOKING_JUNIOR_PAIRED',
      targetType: 'Booking',
      targetId: updated.id,
      newState: { supervisedJuniorId: juniorWorkerProfileId },
    });
    res.json({ booking: updated });
  })
);

// ── Platform, Catalog & Subscription Entitlement Configuration ────────────
adminRouter.get(
  '/configs',
  asyncHandler(async (_req, res) => {
    const configs = await prisma.platformConfig.findMany({ orderBy: { key: 'asc' } });
    res.json({ configs });
  })
);

adminRouter.put(
  '/configs/:key',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      value: z.record(z.string(), z.unknown()),
      description: z.string().trim().max(300).optional(),
    });
    const data = schema.parse(req.body);
    const updated = await updatePlatformConfig(
      String(req.params.key),
      data.value as Prisma.InputJsonValue,
      req.auth!.userId,
      data.description
    );
    res.json({ config: updated });
  })
);

adminRouter.get(
  '/catalog-config',
  asyncHandler(async (_req, res) => {
    const [plans, services, categories] = await Promise.all([
      prisma.subscriptionPlan.findMany({ orderBy: { monthlyPriceInr: 'asc' } }),
      prisma.serviceCatalogItem.findMany({
        include: {
          category: { select: { id: true, slug: true, name: true } },
          requiredSkill: { select: { id: true, name: true } },
          planEntitlements: {
            include: { plan: { select: { id: true, code: true, name: true } } },
          },
        },
        orderBy: [{ category: { sortOrder: 'asc' } }, { name: 'asc' }],
      }),
      prisma.serviceCategory.findMany({ orderBy: { sortOrder: 'asc' } }),
    ]);
    res.json({ plans, services, categories });
  })
);

adminRouter.patch(
  '/catalog-config/services/:id',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      defaultBookingMode: z.nativeEnum(BookingMode).optional(),
      allowFast: z.boolean().optional(),
      allowAdvance: z.boolean().optional(),
      isAdvanceOriented: z.boolean().optional(),
      standardPrice: z.number().int().min(1).optional(),
      premiumPrice: z.number().int().min(1).optional(),
      isActive: z.boolean().optional(),
    });
    const data = schema.parse(req.body);
    const serviceId = String(req.params.id);
    const prev = await prisma.serviceCatalogItem.findUnique({ where: { id: serviceId } });
    if (!prev) throw new AppError(404, 'Service not found', 'SERVICE_NOT_FOUND');

    const updated = await prisma.serviceCatalogItem.update({
      where: { id: serviceId },
      data,
    });

    await recordAdminAudit({
      adminId: req.auth!.userId,
      action: 'SERVICE_CONFIG_UPDATED',
      targetType: 'ServiceCatalogItem',
      targetId: serviceId,
      previousState: { allowFast: prev.allowFast, allowAdvance: prev.allowAdvance, defaultBookingMode: prev.defaultBookingMode },
      newState: data as Prisma.InputJsonValue,
    });

    res.json({ service: updated });
  })
);

adminRouter.put(
  '/catalog-config/entitlements',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      planCode: z.nativeEnum(SubscriptionTier),
      serviceId: z.string().uuid(),
      canAccessService: z.boolean(),
      allowFast: z.boolean(),
      allowAdvance: z.boolean(),
      ultraFastUnlocked: z.boolean().default(false),
      notes: z.string().trim().max(300).optional(),
    });
    const data = schema.parse(req.body);
    const plan = await prisma.subscriptionPlan.findUnique({ where: { code: data.planCode } });
    if (!plan) throw new AppError(404, 'Plan not found', 'PLAN_NOT_FOUND');

    const entitlement = await prisma.planServiceEntitlement.upsert({
      where: { planId_serviceId: { planId: plan.id, serviceId: data.serviceId } },
      update: {
        canAccessService: data.canAccessService,
        allowFast: data.allowFast,
        allowAdvance: data.allowAdvance,
        ultraFastUnlocked: data.ultraFastUnlocked,
        notes: data.notes,
      },
      create: {
        planId: plan.id,
        serviceId: data.serviceId,
        canAccessService: data.canAccessService,
        allowFast: data.allowFast,
        allowAdvance: data.allowAdvance,
        ultraFastUnlocked: data.ultraFastUnlocked,
        notes: data.notes,
      },
    });

    await recordAdminAudit({
      adminId: req.auth!.userId,
      action: 'PLAN_ENTITLEMENT_UPDATED',
      targetType: 'PlanServiceEntitlement',
      targetId: entitlement.id,
      newState: data as Prisma.InputJsonValue,
    });

    res.json({ entitlement });
  })
);

// ── Demo Payments, Refunds, Complaints, Reviews & Analytics ───────────────
adminRouter.get(
  '/payments',
  asyncHandler(async (_req, res) => {
    const [payments, ledgers] = await Promise.all([
      prisma.demoPayment.findMany({
        include: {
          booking: { select: { bookingCode: true, status: true, service: { select: { name: true } } } },
          customer: { select: { fullName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      prisma.workerEarningLedger.findMany({
        include: {
          booking: { select: { bookingCode: true, service: { select: { name: true } } } },
          workerProfile: { include: { user: { select: { fullName: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);
    res.json({ isDemo: true, payments, ledgers });
  })
);

adminRouter.post(
  '/payments/:id/refund',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      amount: z.number().int().min(1).optional(),
      reason: z.string().trim().min(3).max(300).default('Admin demo refund'),
    });
    const data = schema.parse(req.body || {});
    const paymentId = String(req.params.id);

    const payment = await prisma.demoPayment.findUnique({ where: { id: paymentId } });
    if (!payment) throw new AppError(404, 'Payment record not found', 'NOT_FOUND');
    if (payment.status !== DemoPaymentStatus.SUCCEEDED) {
      throw new AppError(409, 'Only SUCCEEDED demo payments can be refunded', 'INVALID_STATE');
    }

    const refundAmount = data.amount && data.amount <= payment.amount ? data.amount : payment.amount;
    const updated = await prisma.$transaction(async (tx) => {
      const p = await tx.demoPayment.update({
        where: { id: payment.id },
        data: {
          status: DemoPaymentStatus.REFUNDED,
          refundedAt: new Date(),
          refundAmount,
        },
      });
      await tx.booking.update({
        where: { id: payment.bookingId },
        data: { paymentStatus: BookingPaymentStatus.REFUNDED },
      });
      await recordAdminAudit(
        {
          adminId: req.auth!.userId,
          action: 'DEMO_PAYMENT_REFUNDED',
          targetType: 'DemoPayment',
          targetId: payment.id,
          newState: { refundAmount, reason: data.reason },
        },
        tx
      );
      return p;
    });

    res.json({ isDemo: true, payment: updated });
  })
);

adminRouter.get(
  '/complaints',
  asyncHandler(async (_req, res) => {
    const complaints = await prisma.supportComplaint.findMany({
      include: {
        booking: { select: { id: true, bookingCode: true, service: { select: { name: true } } } },
        reporter: { select: { fullName: true, email: true, role: true } },
        againstWorker: { include: { user: { select: { fullName: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ complaints });
  })
);

adminRouter.patch(
  '/complaints/:id',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      status: z.enum(['OPEN', 'IN_PROGRESS', 'ESCALATED', 'RESOLVED', 'CLOSED']),
      resolutionNote: z.string().trim().max(1000).optional(),
    });
    const data = schema.parse(req.body);
    const updated = await prisma.supportComplaint.update({
      where: { id: String(req.params.id) },
      data: {
        status: data.status,
        ...(data.resolutionNote !== undefined ? { resolutionNote: data.resolutionNote } : {}),
        ...(data.status === 'RESOLVED' || data.status === 'CLOSED'
          ? { resolvedById: req.auth!.userId, resolvedAt: new Date() }
          : {}),
      },
    });
    await recordAdminAudit({
      adminId: req.auth!.userId,
      action: `COMPLAINT_${data.status}`,
      targetType: 'SupportComplaint',
      targetId: updated.id,
      note: data.resolutionNote,
    });
    res.json({ complaint: updated });
  })
);

adminRouter.get(
  '/reviews',
  asyncHandler(async (_req, res) => {
    const reviews = await prisma.bookingReview.findMany({
      include: {
        booking: { select: { bookingCode: true, service: { select: { name: true } } } },
        customer: { select: { fullName: true } },
        workerProfile: { include: { user: { select: { fullName: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ reviews });
  })
);

adminRouter.patch(
  '/reviews/:id',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      isVisible: z.boolean(),
      moderationNote: z.string().trim().max(500).optional(),
    });
    const data = schema.parse(req.body);
    const review = await prisma.bookingReview.update({
      where: { id: String(req.params.id) },
      data: {
        isVisible: data.isVisible,
        moderatedById: req.auth!.userId,
        moderationNote: data.moderationNote,
      },
    });
    res.json({ review });
  })
);

adminRouter.get(
  '/analytics',
  asyncHandler(async (_req, res) => {
    const [
      totalBookings,
      completedBookings,
      searchingBookings,
      cancelledBookings,
      noWorkerBookings,
      onlineWorkers,
      approvedWorkers,
      openComplaints,
      totalCustomers,
      revenueAgg,
      recentBookings,
    ] = await Promise.all([
      prisma.booking.count(),
      prisma.booking.count({ where: { status: { in: [BookingStatus.COMPLETED, BookingStatus.CLOSED] } } }),
      prisma.booking.count({ where: { status: BookingStatus.SEARCHING } }),
      prisma.booking.count({ where: { status: BookingStatus.CANCELLED } }),
      prisma.booking.count({ where: { status: BookingStatus.NO_WORKER_FOUND } }),
      prisma.workerProfile.count({ where: { dutyStatus: 'online', isReadyToGo: true } }),
      prisma.workerProfile.count({ where: { isApprovedWorker: true } }),
      prisma.supportComplaint.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS', 'ESCALATED'] } } }),
      prisma.user.count({ where: { role: UserRole.CUSTOMER } }),
      prisma.demoPayment.aggregate({
        where: { status: DemoPaymentStatus.SUCCEEDED },
        _sum: { amount: true },
      }),
      prisma.booking.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          service: { select: { name: true } },
          customer: { select: { fullName: true } },
          assignedWorker: { include: { user: { select: { fullName: true } } } },
        },
      }),
    ]);

    const successRate =
      totalBookings > 0 ? Math.round(((totalBookings - noWorkerBookings - cancelledBookings) / totalBookings) * 100) : 100;

    res.json({
      stats: {
        totalBookings,
        completedBookings,
        searchingBookings,
        cancelledBookings,
        noWorkerBookings,
        onlineWorkers,
        approvedWorkers,
        openComplaints,
        totalCustomers,
        demoRevenueInr: revenueAgg._sum.amount ?? 0,
        successRate,
      },
      recentBookings,
    });
  })
);

adminRouter.post(
  '/notifications/broadcast',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      title: z.string().trim().min(2).max(120),
      message: z.string().trim().min(2).max(1000),
      type: z.enum(['broadcast', 'promotion', 'alert', 'system']).default('broadcast'),
      audience: z.enum(['all', 'customers', 'workers', 'b2b']).default('all'),
    });
    const data = schema.parse(req.body);

    const roleFilter =
      data.audience === 'customers'
        ? [UserRole.CUSTOMER]
        : data.audience === 'workers'
        ? [UserRole.WORKER]
        : data.audience === 'b2b'
        ? [UserRole.B2B]
        : [UserRole.CUSTOMER, UserRole.WORKER, UserRole.B2B];

    const users = await prisma.user.findMany({
      where: { role: { in: roleFilter } },
      select: { id: true },
    });

    const batchId = crypto.randomBytes(4).toString('hex');
    await prisma.$transaction(async (tx) => {
      for (const u of users) {
        await enqueueNotificationOutbox(
          {
            userId: u.id,
            eventType: 'notification:new',
            room: `user:${u.id}`,
            priority: data.type === 'alert' ? NotificationPriority.HIGH : NotificationPriority.NORMAL,
            title: data.title,
            message: data.message,
            category: data.type,
            payload: { title: data.title, message: data.message, type: data.type },
            dedupeKey: `broadcast:${batchId}:${u.id}`,
          },
          tx
        );
      }
    });

    await flushNotificationOutbox();
    res.status(201).json({ sentCount: users.length });
  })
);

adminRouter.get(
  '/warranty-claims',
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
    const claims = await listWarrantyClaimsForAdmin(status);
    res.json({ claims });
  })
);

adminRouter.post(
  '/warranty-claims/:id/resolve',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      status: z.enum(['APPROVED', 'REWORK_ASSIGNED', 'SETTLED', 'REJECTED']),
      adminNote: z.string().trim().min(3).max(500),
    });
    const data = schema.parse(req.body);
    const claim = await resolveWarrantyClaim({
      claimId: String(req.params.id),
      adminId: req.auth!.userId,
      status: data.status,
      adminNote: data.adminNote,
    });
    res.json({ claim });
  })
);

adminRouter.post(
  '/workers/:workerProfileId/waive-strikes',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      note: z.string().trim().min(3).max(300).default('Cleared by Admin'),
    });
    const data = schema.parse(req.body || {});
    const worker = await waiveWorkerStrikesAndCooldown({
      workerProfileId: String(req.params.workerProfileId),
      adminId: req.auth!.userId,
      note: data.note,
    });
    res.json({ worker });
  })
);

// ============================================================================
// ADMIN B2B PORTAL OPERATIONS
// ============================================================================

adminRouter.get(
  '/b2b/overview',
  asyncHandler(async (_req, res) => {
    const overview = await getAdminB2BOverview();
    res.json(overview);
  })
);

adminRouter.patch(
  '/b2b/contracts/:id',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      status: z.enum(['ACTIVE', 'PAUSED', 'CANCELLED', 'PENDING_APPROVAL']),
      monthlyValueInr: z.coerce.number().int().min(0).optional(),
      adminNote: z.string().trim().max(500).optional(),
    });
    const data = schema.parse(req.body);
    const contract = await reviewB2BContract(String(req.params.id), data);
    res.json({ contract });
  })
);

adminRouter.post(
  '/b2b/work-orders/:id/assign',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      workerProfileIds: z.array(z.string().min(1)).min(1),
      adminNotes: z.string().trim().max(600).optional(),
    });
    const data = schema.parse(req.body);
    const workOrder = await assignWorkersToWorkOrder(String(req.params.id), data);
    res.json({ workOrder });
  })
);

adminRouter.patch(
  '/b2b/work-orders/:id/status',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      status: z.enum(['REQUESTED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']),
      adminNotes: z.string().trim().max(600).optional(),
    });
    const data = schema.parse(req.body);
    const workOrder = await updateAdminB2BWorkOrderStatus(String(req.params.id), data);
    res.json({ workOrder });
  })
);

adminRouter.patch(
  '/b2b/support/:id',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED']),
      adminReply: z.string().trim().min(2).max(1000),
    });
    const data = schema.parse(req.body);
    const ticket = await replyAdminB2BSupportTicket(String(req.params.id), data);
    res.json({ ticket });
  })
);

adminRouter.patch(
  '/b2b/invoices/:id',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      status: z.enum(['PAID', 'UNPAID', 'CANCELLED']),
      paymentMethod: z.string().trim().max(80).optional(),
    });
    const data = schema.parse(req.body);
    const invoice = await markAdminB2BInvoicePaid(String(req.params.id), data);
    res.json({ invoice });
  })
);

// ── Social-Media Promo Coupons (Admin-Only Management) ────────────────────

adminRouter.get(
  '/coupons',
  asyncHandler(async (_req, res) => {
    const coupons = await listAdminCoupons();
    res.json({ coupons });
  })
);

adminRouter.post(
  '/coupons',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      code: z.string().trim().min(3).max(32),
      description: z.string().trim().min(2).max(200),
      discountType: z.nativeEnum(CouponDiscountType),
      discountValue: z.number().int().min(1).max(100000),
      maxDiscountInr: z.number().int().min(0).max(100000).optional(),
      minOrderInr: z.number().int().min(0).max(100000).optional(),
      usageLimit: z.number().int().min(1).max(1000000).optional(),
      perUserLimit: z.number().int().min(1).max(100).optional(),
      validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      isActive: z.boolean().optional(),
    });
    const data = schema.parse(req.body);
    const coupon = await createAdminCoupon(req.auth!.userId, data);
    res.status(201).json({ coupon });
  })
);

adminRouter.patch(
  '/coupons/:id',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      description: z.string().trim().min(2).max(200).optional(),
      discountType: z.nativeEnum(CouponDiscountType).optional(),
      discountValue: z.number().int().min(1).max(100000).optional(),
      maxDiscountInr: z.number().int().min(0).max(100000).optional(),
      minOrderInr: z.number().int().min(0).max(100000).optional(),
      usageLimit: z.number().int().min(1).max(1000000).optional(),
      perUserLimit: z.number().int().min(1).max(100).optional(),
      validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      isActive: z.boolean().optional(),
    });
    const data = schema.parse(req.body);
    const coupon = await updateAdminCoupon(req.auth!.userId, String(req.params.id), data);
    res.json({ coupon });
  })
);

adminRouter.delete(
  '/coupons/:id',
  asyncHandler(async (req, res) => {
    const result = await deleteAdminCoupon(req.auth!.userId, String(req.params.id));
    res.json(result);
  })
);

// ── City & Assessment Centre Managers Management ──────────────────────────

const DEFAULT_MANAGER_CITIES = [
  'Ahmedabad',
  'Surat',
  'Vadodara',
  'Rajkot',
  'Gandhinagar',
  'Mumbai',
  'Pune',
  'Bengaluru',
  'Delhi NCR',
  'Jaipur',
];

const createManagerSchema = z.object({
  fullName: z.string().trim().min(2, 'Manager name is required').max(100),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  phone: z.string().trim().regex(/^[0-9+\-\s]{10,15}$/, 'Valid 10-15 digit phone number is required'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  city: z.string().trim().min(2, 'City is required').max(80),
  managedCentreId: z.string().uuid().nullable().optional(),
  address: z.string().trim().max(250).nullable().optional(),
});

const updateManagerSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().regex(/^[0-9+\-\s]{10,15}$/).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  managedCentreId: z.string().uuid().nullable().optional(),
  address: z.string().trim().max(250).nullable().optional(),
  accountStatus: z.enum(['ACTIVE', 'SUSPENDED', 'DEACTIVATED']).optional(),
  password: z.string().min(8).max(100).optional(),
});

adminRouter.get(
  '/managers',
  asyncHandler(async (_req, res) => {
    const [managers, centres, workerCities] = await Promise.all([
      prisma.user.findMany({
        where: { role: UserRole.MANAGER },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          city: true,
          address: true,
          accountStatus: true,
          managedCentreId: true,
          managedCentre: { select: { id: true, name: true, city: true, address: true } },
          createdAt: true,
          updatedAt: true,
        },
        orderBy: [{ city: 'asc' }, { createdAt: 'desc' }],
      }),
      prisma.assessmentCentre.findMany({
        where: { isActive: true },
        orderBy: [{ city: 'asc' }, { name: 'asc' }],
      }),
      prisma.workerProfile.findMany({
        distinct: ['city'],
        select: { city: true },
      }),
    ]);

    const citySet = new Set<string>(DEFAULT_MANAGER_CITIES);
    for (const c of centres) if (c.city) citySet.add(c.city);
    for (const m of managers) if (m.city) citySet.add(m.city);
    for (const w of workerCities) if (w.city) citySet.add(w.city);

    res.json({
      managers,
      centres,
      cities: Array.from(citySet).sort((a, b) => a.localeCompare(b)),
    });
  })
);

adminRouter.post(
  '/managers',
  asyncHandler(async (req, res) => {
    const data = createManagerSchema.parse(req.body);
    const normalizedPhone = data.phone.replace(/\s+/g, '');

    const existing = await prisma.user.findFirst({
      where: {
        OR: [{ email: data.email }, { phone: normalizedPhone }],
      },
      select: { id: true, email: true, phone: true },
    });
    if (existing) {
      if (existing.email === data.email) {
        throw new AppError(409, 'An account with this email already exists.', 'DUPLICATE_EMAIL');
      }
      throw new AppError(409, 'An account with this phone number already exists.', 'DUPLICATE_PHONE');
    }

    let resolvedCentre = null;
    if (data.managedCentreId) {
      resolvedCentre = await prisma.assessmentCentre.findUnique({
        where: { id: data.managedCentreId },
      });
      if (!resolvedCentre) {
        throw new AppError(404, 'Selected Assessment Centre / Hub not found.', 'CENTRE_NOT_FOUND');
      }
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    const assignedCity = resolvedCentre?.city || data.city;

    const manager = await prisma.user.create({
      data: {
        fullName: data.fullName,
        email: data.email,
        phone: normalizedPhone,
        passwordHash,
        role: UserRole.MANAGER,
        accountStatus: AccountStatus.ACTIVE,
        city: assignedCity,
        managedCentreId: resolvedCentre?.id ?? null,
        address: data.address?.trim() || resolvedCentre?.address || `${assignedCity} Operations Hub`,
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        city: true,
        address: true,
        accountStatus: true,
        managedCentreId: true,
        managedCentre: { select: { id: true, name: true, city: true, address: true } },
        createdAt: true,
      },
    });

    await recordAdminAudit({
      adminId: req.auth!.userId,
      action: 'MANAGER_CREATED',
      targetType: 'User',
      targetId: manager.id,
      newState: { city: assignedCity, managedCentreId: manager.managedCentreId, email: manager.email },
    });
    invalidateDemoWorkersCache();

    res.status(201).json({ manager });
  })
);

adminRouter.patch(
  '/managers/:id',
  asyncHandler(async (req, res) => {
    const managerId = String(req.params.id);
    const data = updateManagerSchema.parse(req.body);

    const existing = await prisma.user.findUnique({
      where: { id: managerId },
      select: { id: true, role: true, city: true, managedCentreId: true, phone: true },
    });
    if (!existing || existing.role !== UserRole.MANAGER) {
      throw new AppError(404, 'Manager account not found.', 'MANAGER_NOT_FOUND');
    }

    const normalizedPhone = data.phone ? data.phone.replace(/\s+/g, '') : undefined;
    if (normalizedPhone && normalizedPhone !== existing.phone) {
      const phoneTaken = await prisma.user.findFirst({
        where: { phone: normalizedPhone, id: { not: managerId } },
        select: { id: true },
      });
      if (phoneTaken) {
        throw new AppError(409, 'This phone number is already used by another account.', 'DUPLICATE_PHONE');
      }
    }

    let resolvedCentreId = data.managedCentreId;
    let resolvedCity = data.city;
    if (data.managedCentreId) {
      const centre = await prisma.assessmentCentre.findUnique({ where: { id: data.managedCentreId } });
      if (!centre) {
        throw new AppError(404, 'Selected Assessment Centre / Hub not found.', 'CENTRE_NOT_FOUND');
      }
      if (!resolvedCity) resolvedCity = centre.city;
    } else if (data.managedCentreId === null) {
      resolvedCentreId = null;
    }

    const passwordHash = data.password ? await bcrypt.hash(data.password, 10) : undefined;

    const updated = await prisma.user.update({
      where: { id: managerId },
      data: {
        ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
        ...(normalizedPhone !== undefined ? { phone: normalizedPhone } : {}),
        ...(resolvedCity !== undefined ? { city: resolvedCity } : {}),
        ...(resolvedCentreId !== undefined ? { managedCentreId: resolvedCentreId } : {}),
        ...(data.address !== undefined ? { address: data.address } : {}),
        ...(data.accountStatus !== undefined ? { accountStatus: data.accountStatus as AccountStatus } : {}),
        ...(passwordHash ? { passwordHash } : {}),
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        city: true,
        address: true,
        accountStatus: true,
        managedCentreId: true,
        managedCentre: { select: { id: true, name: true, city: true, address: true } },
        updatedAt: true,
      },
    });

    if (data.accountStatus && data.accountStatus !== 'ACTIVE') {
      await prisma.userSession.updateMany({
        where: { userId: managerId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      invalidateSessionCache();
    }

    await recordAdminAudit({
      adminId: req.auth!.userId,
      action: 'MANAGER_UPDATED',
      targetType: 'User',
      targetId: managerId,
      newState: { city: updated.city, managedCentreId: updated.managedCentreId, status: updated.accountStatus },
    });
    invalidateDemoWorkersCache();

    res.json({ manager: updated });
  })
);

adminRouter.delete(
  '/managers/:id',
  asyncHandler(async (req, res) => {
    const managerId = String(req.params.id);
    const existing = await prisma.user.findUnique({
      where: { id: managerId },
      select: { id: true, role: true, email: true, city: true },
    });
    if (!existing || existing.role !== UserRole.MANAGER) {
      throw new AppError(404, 'Manager account not found.', 'MANAGER_NOT_FOUND');
    }

    await prisma.user.delete({ where: { id: managerId } });
    invalidateSessionCache();
    invalidateDemoWorkersCache();

    await recordAdminAudit({
      adminId: req.auth!.userId,
      action: 'MANAGER_DELETED',
      targetType: 'User',
      targetId: managerId,
      previousState: { email: existing.email, city: existing.city },
    });

    res.json({ ok: true, deletedId: managerId });
  })
);

adminRouter.post(
  '/centres',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(3).max(120),
      city: z.string().trim().min(2).max(80),
      address: z.string().trim().min(5).max(250),
      dailyCapacity: z.coerce.number().int().min(5).max(500).default(30),
    });
    const data = schema.parse(req.body);
    const centre = await prisma.assessmentCentre.upsert({
      where: { name_city: { name: data.name, city: data.city } },
      update: { address: data.address, dailyCapacity: data.dailyCapacity, isActive: true },
      create: {
        name: data.name,
        city: data.city,
        address: data.address,
        dailyCapacity: data.dailyCapacity,
        isActive: true,
      },
    });
    res.status(201).json({ centre });
  })
);
