import { Router } from 'express';
import {
  BookingStatus,
  DailyAttendanceStatus,
  TrainingEnrollmentStatus,
  TrainingTestResult,
  UserRole,
} from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { AppError, asyncHandler } from '../lib/errors.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { invalidateDemoWorkersCache } from './authRoutes.js';
import {
  approveTrainingEnrollment,
  createTrainingVideo,
  deleteTrainingVideo,
  directScheduleRookie,
  getManagerTrainingOverview,
  gradeTrainingTest,
  markRookieDroppedOut,
  markTrainingAttendance,
  promoteEnrollmentToJunior,
  rejectTrainingEnrollment,
  updateEnrollmentSchedule,
  updateSkillTrainingConfig,
} from '../services/trainingService.js';

export const managerRouter = Router();

managerRouter.use(requireAuth, requireRole(UserRole.MANAGER));

async function resolveManagerScope(userId: string, role: UserRole, overrideCity?: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      fullName: true,
      email: true,
      city: true,
      managedCentreId: true,
      managedCentre: {
        select: { id: true, name: true, city: true, address: true, dailyCapacity: true, isActive: true },
      },
    },
  });
  if (!user) {
    throw new AppError(404, 'Manager account not found', 'NOT_FOUND');
  }

  const city =
    (role === UserRole.ADMIN && overrideCity?.trim()) ||
    user.managedCentre?.city ||
    user.city ||
    'Ahmedabad';

  return {
    manager: user,
    city,
    managedCentre: user.managedCentre,
    centreId: user.managedCentreId,
    scopeMode: user.managedCentreId ? 'CENTRE_AND_CITY' : 'CITY',
  };
}

managerRouter.get(
  '/notifications',
  asyncHandler(async (req, res) => {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.auth!.userId },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });
    res.json({ notifications });
  })
);

managerRouter.patch(
  '/notifications/read-all',
  asyncHandler(async (req, res) => {
    await prisma.notification.updateMany({
      where: { userId: req.auth!.userId, isRead: false },
      data: { isRead: true },
    });
    res.json({ ok: true });
  })
);

managerRouter.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(
      req.auth!.userId,
      req.auth!.role,
      typeof req.query.city === 'string' ? req.query.city : undefined
    );

    const cityFilter = { equals: scope.city, mode: 'insensitive' as const };
    const activeStatuses: BookingStatus[] = [
      BookingStatus.SEARCHING,
      BookingStatus.PENDING_WORKER_ACCEPTANCE,
      BookingStatus.AWAITING_PAYMENT,
      BookingStatus.CONFIRMED,
      BookingStatus.ASSIGNED,
      BookingStatus.ACCEPTED,
      BookingStatus.EN_ROUTE,
      BookingStatus.ARRIVED,
      BookingStatus.OTP_VERIFIED,
      BookingStatus.IN_PROGRESS,
    ];

    const [
      totalBookings,
      activeBookings,
      completedBookings,
      totalWorkers,
      onlineWorkers,
      rookiesInCentre,
      openComplaints,
      recentBookings,
      cityWorkers,
      cityCentres,
      recentComplaints,
    ] = await Promise.all([
      prisma.booking.count({ where: { city: cityFilter } }),
      prisma.booking.count({ where: { city: cityFilter, status: { in: activeStatuses } } }),
      prisma.booking.count({ where: { city: cityFilter, status: { in: [BookingStatus.COMPLETED, BookingStatus.CLOSED] } } }),
      prisma.workerProfile.count({ where: { city: cityFilter, isApprovedWorker: true } }),
      prisma.workerProfile.count({ where: { city: cityFilter, isApprovedWorker: true, dutyStatus: 'online' } }),
      prisma.rookieTrainingEnrollment.count({
        where: {
          ...(scope.centreId ? { centreId: scope.centreId } : { centre: { city: cityFilter } }),
          status: {
            in: [
              TrainingEnrollmentStatus.REQUESTED,
              TrainingEnrollmentStatus.APPROVED_SCHEDULED,
              TrainingEnrollmentStatus.IN_TRAINING,
            ],
          },
        },
      }),
      prisma.supportComplaint.count({
        where: {
          status: { in: ['OPEN', 'IN_REVIEW'] },
          OR: [{ booking: { city: cityFilter } }, { reporter: { city: cityFilter } }],
        },
      }),
      prisma.booking.findMany({
        where: { city: cityFilter },
        select: {
          id: true,
          bookingCode: true,
          status: true,
          bookingMode: true,
          city: true,
          address: true,
          totalAmount: true,
          createdAt: true,
          service: { select: { name: true } },
          category: { select: { name: true } },
          customer: { select: { id: true, fullName: true, phone: true } },
          assignedWorker: { select: { id: true, workerCode: true, user: { select: { fullName: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
      prisma.workerProfile.findMany({
        where: { city: cityFilter },
        select: {
          id: true,
          workerCode: true,
          dutyStatus: true,
          isOccupied: true,
          isApprovedWorker: true,
          ratingAvg: true,
          completedBookingsCount: true,
          user: { select: { id: true, fullName: true, email: true, phone: true } },
          approvedSkills: {
            where: { approvalStatus: 'ACTIVE' },
            select: {
              currentLevel: true,
              skill: { select: { name: true, category: { select: { name: true } } } },
            },
          },
        },
        orderBy: [{ dutyStatus: 'desc' }, { createdAt: 'desc' }],
        take: 25,
      }),
      prisma.assessmentCentre.findMany({
        where: { city: cityFilter, isActive: true },
        orderBy: { name: 'asc' },
      }),
      prisma.supportComplaint.findMany({
        where: {
          OR: [{ booking: { city: cityFilter } }, { reporter: { city: cityFilter } }],
        },
        select: {
          id: true,
          complaintCode: true,
          category: true,
          priority: true,
          status: true,
          subject: true,
          createdAt: true,
          reporter: { select: { fullName: true } },
          booking: { select: { bookingCode: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
    ]);

    res.json({
      scope: {
        city: scope.city,
        scopeMode: scope.scopeMode,
        managedCentre: scope.managedCentre,
        managerName: scope.manager.fullName,
        managerEmail: scope.manager.email,
      },
      stats: {
        totalBookings,
        activeBookings,
        completedBookings,
        totalWorkers,
        onlineWorkers,
        rookiesInCentre,
        openComplaints,
      },
      centres: cityCentres,
      recentBookings,
      workers: cityWorkers,
      complaints: recentComplaints,
    });
  })
);

managerRouter.get(
  '/bookings',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(
      req.auth!.userId,
      req.auth!.role,
      typeof req.query.city === 'string' ? req.query.city : undefined
    );
    const status = typeof req.query.status === 'string' && req.query.status !== 'ALL' ? req.query.status : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const bookings = await prisma.booking.findMany({
      where: {
        city: { equals: scope.city, mode: 'insensitive' },
        ...(status ? { status: status as BookingStatus } : {}),
        ...(search
          ? {
              OR: [
                { bookingCode: { contains: search, mode: 'insensitive' } },
                { service: { name: { contains: search, mode: 'insensitive' } } },
                { customer: { fullName: { contains: search, mode: 'insensitive' } } },
                { assignedWorker: { user: { fullName: { contains: search, mode: 'insensitive' } } } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        bookingCode: true,
        status: true,
        bookingMode: true,
        city: true,
        address: true,
        totalAmount: true,
        createdAt: true,
        scheduledStartAt: true,
        service: { select: { name: true } },
        category: { select: { name: true } },
        customer: { select: { fullName: true, phone: true } },
        assignedWorker: { select: { workerCode: true, user: { select: { fullName: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });

    res.json({ city: scope.city, bookings });
  })
);

managerRouter.get(
  '/workers',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(
      req.auth!.userId,
      req.auth!.role,
      typeof req.query.city === 'string' ? req.query.city : undefined
    );
    const workers = await prisma.workerProfile.findMany({
      where: { city: { equals: scope.city, mode: 'insensitive' } },
      select: {
        id: true,
        workerCode: true,
        dutyStatus: true,
        isOccupied: true,
        isApprovedWorker: true,
        ratingAvg: true,
        completedBookingsCount: true,
        city: true,
        user: { select: { id: true, fullName: true, email: true, phone: true } },
        approvedSkills: {
          where: { approvalStatus: 'ACTIVE' },
          select: {
            currentLevel: true,
            supervisedJobsCompleted: true,
            supervisedJobsRequired: true,
            skill: { select: { name: true, category: { select: { name: true } } } },
          },
        },
      },
      orderBy: [{ dutyStatus: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });

    res.json({ city: scope.city, workers });
  })
);

managerRouter.get(
  '/centre',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(
      req.auth!.userId,
      req.auth!.role,
      typeof req.query.city === 'string' ? req.query.city : undefined
    );
    const cityFilter = { equals: scope.city, mode: 'insensitive' as const };
    const centreWhere = scope.centreId ? { centreId: scope.centreId } : { centre: { city: cityFilter } };

    const [centres, enrollments, appointments] = await Promise.all([
      prisma.assessmentCentre.findMany({
        where: { city: cityFilter, isActive: true },
        orderBy: { name: 'asc' },
      }),
      prisma.rookieTrainingEnrollment.findMany({
        where: centreWhere,
        include: {
          workerProfile: { select: { workerCode: true, user: { select: { fullName: true, email: true, phone: true } } } },
          skill: { select: { name: true } },
          centre: { select: { name: true, city: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      prisma.assessmentAppointment.findMany({
        where: centreWhere,
        include: {
          workerProfile: { select: { workerCode: true, user: { select: { fullName: true, phone: true } } } },
          skill: { select: { name: true } },
          centre: { select: { name: true, city: true } },
        },
        orderBy: { startTime: 'desc' },
        take: 30,
      }),
    ]);

    res.json({
      city: scope.city,
      managedCentre: scope.managedCentre,
      centres,
      enrollments,
      appointments,
    });
  })
);

managerRouter.get(
  '/complaints',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(
      req.auth!.userId,
      req.auth!.role,
      typeof req.query.city === 'string' ? req.query.city : undefined
    );
    const cityFilter = { equals: scope.city, mode: 'insensitive' as const };

    const complaints = await prisma.supportComplaint.findMany({
      where: {
        OR: [{ booking: { city: cityFilter } }, { reporter: { city: cityFilter } }],
      },
      include: {
        reporter: { select: { fullName: true, email: true, phone: true } },
        booking: { select: { bookingCode: true, status: true, service: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    res.json({ city: scope.city, complaints });
  })
);

// ── Rookie Training Academy & Operations (Manager Territory Scoped) ─────────

async function assertCentreInManagerScope(scope: { city: string; centreId: string | null }, centreId: string) {
  const centre = await prisma.assessmentCentre.findUnique({ where: { id: centreId } });
  if (!centre) {
    throw new AppError(404, 'Training centre not found', 'CENTRE_NOT_FOUND');
  }
  if (centre.city.toLowerCase() !== scope.city.toLowerCase()) {
    throw new AppError(403, `Centre belongs to ${centre.city}, outside your ${scope.city} territory.`, 'OUT_OF_TERRITORY');
  }
  if (scope.centreId && centre.id !== scope.centreId) {
    throw new AppError(403, 'You can only schedule trainees into your assigned hub centre.', 'OUT_OF_CENTRE_SCOPE');
  }
}

async function assertEnrollmentInManagerScope(scope: { city: string; centreId: string | null }, enrollmentId: string) {
  const enrollment = await prisma.rookieTrainingEnrollment.findUnique({
    where: { id: enrollmentId },
    select: {
      id: true,
      centreId: true,
      centre: { select: { city: true } },
      workerProfile: { select: { city: true } },
    },
  });
  if (!enrollment) {
    throw new AppError(404, 'Training enrollment not found', 'NOT_FOUND');
  }
  if (enrollment.centreId) {
    if (scope.centreId && enrollment.centreId !== scope.centreId) {
      throw new AppError(403, 'This trainee belongs to a different centre.', 'OUT_OF_CENTRE_SCOPE');
    }
    if (enrollment.centre?.city && enrollment.centre.city.toLowerCase() !== scope.city.toLowerCase()) {
      throw new AppError(403, 'This trainee belongs to a different city.', 'OUT_OF_TERRITORY');
    }
  } else if (
    enrollment.workerProfile.city &&
    enrollment.workerProfile.city.toLowerCase() !== scope.city.toLowerCase()
  ) {
    throw new AppError(403, 'This trainee belongs to a different city.', 'OUT_OF_TERRITORY');
  }
}

managerRouter.get(
  '/training/overview',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(req.auth!.userId, req.auth!.role);
    const overview = await getManagerTrainingOverview({
      city: scope.city,
      centreId: scope.centreId,
    });
    res.json({
      ...overview,
      scope: {
        city: scope.city,
        managedCentre: scope.managedCentre,
      },
    });
  })
);

managerRouter.post(
  '/training/enrollments/direct-schedule',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(req.auth!.userId, req.auth!.role);
    const schema = z.object({
      workerProfileId: z.string().uuid(),
      skillId: z.string().uuid(),
      centreId: z.string().uuid(),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      dailyStartTime: z.string().regex(/^\d{2}:\d{2}$/),
      dailyEndTime: z.string().regex(/^\d{2}:\d{2}$/),
      weeklyOffDay: z.number().int().min(0).max(6).optional(),
    });
    const data = schema.parse(req.body);
    await assertCentreInManagerScope(scope, data.centreId);
    const worker = await prisma.workerProfile.findUnique({
      where: { id: data.workerProfileId },
      select: { city: true },
    });
    if (!worker) throw new AppError(404, 'Rookie profile not found', 'PROFILE_NOT_FOUND');
    if (worker.city && worker.city.toLowerCase() !== scope.city.toLowerCase()) {
      throw new AppError(403, `Worker is registered in ${worker.city}, outside your ${scope.city} territory.`, 'OUT_OF_TERRITORY');
    }
    const enrollment = await directScheduleRookie(req.auth!.userId, data);
    invalidateDemoWorkersCache();
    res.status(201).json({ enrollment });
  })
);

managerRouter.patch(
  '/training/enrollments/:id/schedule',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(req.auth!.userId, req.auth!.role);
    const enrollmentId = String(req.params.id);
    await assertEnrollmentInManagerScope(scope, enrollmentId);
    const schema = z.object({
      centreId: z.string().uuid(),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      dailyStartTime: z.string().regex(/^\d{2}:\d{2}$/),
      dailyEndTime: z.string().regex(/^\d{2}:\d{2}$/),
      weeklyOffDay: z.number().int().min(0).max(6).optional(),
    });
    const data = schema.parse(req.body);
    await assertCentreInManagerScope(scope, data.centreId);
    const enrollment = await updateEnrollmentSchedule(req.auth!.userId, enrollmentId, data);
    invalidateDemoWorkersCache();
    res.json({ enrollment });
  })
);

managerRouter.post(
  '/training/enrollments/:id/approve',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(req.auth!.userId, req.auth!.role);
    const enrollmentId = String(req.params.id);
    await assertEnrollmentInManagerScope(scope, enrollmentId);
    const schema = z.object({
      centreId: z.string().uuid(),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      dailyStartTime: z.string().regex(/^\d{2}:\d{2}$/),
      dailyEndTime: z.string().regex(/^\d{2}:\d{2}$/),
      weeklyOffDay: z.number().int().min(0).max(6).optional(),
    });
    const data = schema.parse(req.body);
    await assertCentreInManagerScope(scope, data.centreId);
    const enrollment = await approveTrainingEnrollment(req.auth!.userId, enrollmentId, data);
    invalidateDemoWorkersCache();
    res.json({ enrollment });
  })
);

managerRouter.post(
  '/training/enrollments/:id/reject',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(req.auth!.userId, req.auth!.role);
    const enrollmentId = String(req.params.id);
    await assertEnrollmentInManagerScope(scope, enrollmentId);
    const schema = z.object({ reason: z.string().trim().min(3).max(500) });
    const data = schema.parse(req.body);
    const enrollment = await rejectTrainingEnrollment(req.auth!.userId, enrollmentId, data.reason);
    invalidateDemoWorkersCache();
    res.json({ enrollment });
  })
);

managerRouter.post(
  '/training/enrollments/:id/attendance',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(req.auth!.userId, req.auth!.role);
    const enrollmentId = String(req.params.id);
    await assertEnrollmentInManagerScope(scope, enrollmentId);
    const schema = z.object({
      attendanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      status: z.nativeEnum(DailyAttendanceStatus),
      remarks: z.string().trim().max(300).optional(),
    });
    const data = schema.parse(req.body);
    const enrollment = await markTrainingAttendance(req.auth!.userId, enrollmentId, data);
    res.json({ enrollment });
  })
);

managerRouter.post(
  '/training/attendance/bulk',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(req.auth!.userId, req.auth!.role);
    const schema = z.object({
      attendanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      entries: z
        .array(
          z.object({
            enrollmentId: z.string().uuid(),
            status: z.nativeEnum(DailyAttendanceStatus),
            remarks: z.string().trim().max(300).optional(),
          })
        )
        .min(1),
    });
    const data = schema.parse(req.body);
    for (const entry of data.entries) {
      await assertEnrollmentInManagerScope(scope, entry.enrollmentId);
    }
    const results = [];
    for (const entry of data.entries) {
      const updated = await markTrainingAttendance(req.auth!.userId, entry.enrollmentId, {
        attendanceDate: data.attendanceDate,
        status: entry.status,
        remarks: entry.remarks,
      });
      results.push(updated);
    }
    res.json({ updatedCount: results.length, enrollments: results });
  })
);

managerRouter.post(
  '/training/tests/:testId/grade',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(req.auth!.userId, req.auth!.role);
    const testId = String(req.params.testId);
    const testRow = await prisma.trainingTestRecord.findUnique({
      where: { id: testId },
      select: { enrollmentId: true },
    });
    if (!testRow) throw new AppError(404, 'Test record not found', 'TEST_NOT_FOUND');
    await assertEnrollmentInManagerScope(scope, testRow.enrollmentId);
    const schema = z.object({
      practicalMarks: z.number().int().min(0).max(50),
      theoryMarks: z.number().int().min(0).max(30),
      disciplineMarks: z.number().int().min(0).max(20),
      result: z.nativeEnum(TrainingTestResult),
      extraDaysAdded: z.number().int().min(0).max(21).optional(),
      adminNotes: z.string().trim().max(600).optional(),
      closeAsFailed: z.boolean().optional(),
    });
    const data = schema.parse(req.body);
    const enrollment = await gradeTrainingTest(req.auth!.userId, testId, data);
    res.json({ enrollment });
  })
);

managerRouter.post(
  '/training/enrollments/:id/drop-out',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(req.auth!.userId, req.auth!.role);
    const enrollmentId = String(req.params.id);
    await assertEnrollmentInManagerScope(scope, enrollmentId);
    const schema = z.object({
      reason: z.string().trim().min(3).max(500),
    });
    const data = schema.parse(req.body);
    const enrollment = await markRookieDroppedOut(req.auth!.userId, enrollmentId, data.reason);
    invalidateDemoWorkersCache();
    res.json({ enrollment });
  })
);

managerRouter.post(
  '/training/enrollments/:id/promote-junior',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(req.auth!.userId, req.auth!.role);
    const enrollmentId = String(req.params.id);
    await assertEnrollmentInManagerScope(scope, enrollmentId);
    const enrollment = await promoteEnrollmentToJunior(req.auth!.userId, enrollmentId);
    invalidateDemoWorkersCache();
    res.json({ enrollment });
  })
);

managerRouter.patch(
  '/training/skills/:skillId',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      isTrainingAvailable: z.boolean(),
      trainingDays: z.number().int().min(0).max(120),
      minAttendancePct: z.number().int().min(50).max(100),
      trainingUnavailableReason: z.string().trim().max(400).nullable().optional(),
    });
    const data = schema.parse(req.body);
    const skill = await updateSkillTrainingConfig(req.auth!.userId, String(req.params.skillId), data);
    res.json({ skill });
  })
);

managerRouter.post(
  '/training/videos',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      skillId: z.string().uuid().nullable().optional(),
      title: z.string().trim().min(3).max(200),
      description: z.string().trim().max(500).optional(),
      channelName: z.string().trim().max(120).optional(),
      youtubeUrl: z.string().trim().min(5).max(300),
      durationLabel: z.string().trim().max(20).optional(),
      sortOrder: z.number().int().min(0).max(999).optional(),
      isRequired: z.boolean().optional(),
    });
    const data = schema.parse(req.body);
    const video = await createTrainingVideo(req.auth!.userId, data);
    res.status(201).json({ video });
  })
);

managerRouter.delete(
  '/training/videos/:videoId',
  asyncHandler(async (req, res) => {
    const result = await deleteTrainingVideo(req.auth!.userId, String(req.params.videoId));
    res.json(result);
  })
);
