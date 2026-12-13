import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import {
  BookingMode,
  BookingStatus,
  DemoPaymentMethod,
  UserRole,
  WorkerLevel,
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { AppError, asyncHandler } from '../lib/errors.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { env } from '../config/env.js';
import {
  cancelBooking,
  createBooking,
  reassignOrRescheduleAdvanceBooking,
} from '../services/bookingService.js';
import {
  decideExtraWorkQuotation,
  decryptOtpForCustomer,
  getBookingInvoiceData,
  regenerateBookingOtp,
  submitBookingReview,
} from '../services/executionService.js';
import { processDemoPayment } from '../services/paymentService.js';
import { validateCouponForBooking } from '../services/couponService.js';
import { createWarrantyClaim, getBookingWarranty } from '../services/warrantyService.js';

export const bookingRouter = Router();

bookingRouter.use(requireAuth);

const bookingCreateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.nodeEnv === 'test' ? 500 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many booking requests. Please wait a moment.', code: 'RATE_LIMITED' },
});

const createBookingSchema = z.object({
  serviceSlugOrId: z.string().min(1),
  bookingMode: z.nativeEnum(BookingMode),
  isEmergency: z.boolean().optional(),
  emergencyScenario: z.string().trim().max(160).optional(),
  serviceTier: z.enum(['standard', 'premium']).optional(),
  preferredPaymentMode: z
    .enum(['WALLET_DEMO', 'UPI_DEMO', 'CARD_DEMO', 'ONLINE_DEMO', 'CASH_DEMO', 'WALLET', 'UPI', 'CARD', 'CASH'])
    .optional(),
  city: z.string().trim().min(2).max(80),
  address: z.string().trim().min(4).max(300),
  landmark: z.string().trim().max(150).optional(),
  contactName: z.string().trim().min(2).max(120).optional(),
  contactPhone: z.string().trim().regex(/^[0-9+\-\s]{10,15}$/, 'Valid 10-15 digit contact phone number is required').optional(),
  addressComponents: z.record(z.string(), z.unknown()).optional(),
  addressConfirmed: z.boolean().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  problemDescription: z.string().trim().min(3).max(1500),
  serviceRequirements: z.record(z.string(), z.unknown()).optional(),
  requirementsDelta: z.number().min(0).max(100000).optional(),
  scheduledStartAt: z.string().datetime().optional(),
  preferredWorkerLevel: z.nativeEnum(WorkerLevel).nullable().optional(),
  preferredWorkerId: z.string().uuid().optional(),
  idempotencyKey: z.string().trim().min(6).max(120).optional(),
});

function sanitizeBookingForViewer(booking: any, viewerId: string, viewerRole: UserRole) {
  const isAdmin = viewerRole === UserRole.ADMIN;
  const isCustomer = booking.customerId === viewerId;
  const isAssignedWorker = booking.assignedWorker?.userId === viewerId;

  const showWorkerContact = isAdmin || isAssignedWorker || (isCustomer && booking.workerContactUnlocked);
  const showCustomerContact = isAdmin || isCustomer || (isAssignedWorker && booking.customerContactUnlocked);

  let otpPlain: string | null = null;
  if (
    isCustomer &&
    booking.status === BookingStatus.ARRIVED &&
    booking.otpRecord &&
    !booking.otpRecord.verifiedAt &&
    booking.otpRecord.otpEncrypted
  ) {
    try {
      otpPlain = decryptOtpForCustomer(booking.otpRecord.otpEncrypted);
    } catch {
      otpPlain = null;
    }
  }

  const activeTrackingStatuses: BookingStatus[] = [
    BookingStatus.ACCEPTED,
    BookingStatus.CONFIRMED,
    BookingStatus.EN_ROUTE,
    BookingStatus.ARRIVED,
    BookingStatus.OTP_VERIFIED,
    BookingStatus.IN_PROGRESS,
  ];
  const canSeeLiveWorkerLocation =
    (isCustomer || isAdmin) &&
    Boolean(booking.assignedWorker) &&
    activeTrackingStatuses.includes(booking.status);

  let workerLiveLocation: {
    status: 'LIVE' | 'UNAVAILABLE';
    latitude: number | null;
    longitude: number | null;
    accuracyM: number | null;
    updatedAt: string | null;
  } | null = null;

  if (canSeeLiveWorkerLocation && booking.assignedWorker) {
    const w = booking.assignedWorker;
    const doorstepStages: BookingStatus[] = [
      BookingStatus.ARRIVED,
      BookingStatus.OTP_VERIFIED,
      BookingStatus.IN_PROGRESS,
    ];
    const isDoorstepStage = doorstepStages.includes(booking.status);
    const permissionOk =
      w.locationPermissionState !== 'denied' && w.locationPermissionState !== 'unavailable';
    const freshLoc =
      w.latitude != null &&
      w.longitude != null &&
      permissionOk &&
      w.locationUpdatedAt &&
      Date.now() - new Date(w.locationUpdatedAt).getTime() <= 900_000;

    if (isDoorstepStage && permissionOk) {
      const distKm =
        w.latitude != null && w.longitude != null
          ? Math.hypot(
              (w.latitude - booking.latitude) * 111.32,
              (w.longitude - booking.longitude) * 111.32 * Math.cos((booking.latitude * Math.PI) / 180)
            )
          : null;
      const useDoorstepAnchor = distKm === null || distKm > 0.15;
      workerLiveLocation = {
        status: 'LIVE',
        latitude: useDoorstepAnchor ? booking.latitude : w.latitude,
        longitude: useDoorstepAnchor ? booking.longitude : w.longitude,
        accuracyM: w.locationAccuracyM ?? null,
        updatedAt: w.locationUpdatedAt ? new Date(w.locationUpdatedAt).toISOString() : new Date().toISOString(),
      };
    } else {
      workerLiveLocation = freshLoc
        ? {
            status: 'LIVE',
            latitude: w.latitude,
            longitude: w.longitude,
            accuracyM: w.locationAccuracyM ?? null,
            updatedAt: new Date(w.locationUpdatedAt).toISOString(),
          }
        : {
            status: 'UNAVAILABLE',
            latitude: null,
            longitude: null,
            accuracyM: null,
            updatedAt: w.locationUpdatedAt ? new Date(w.locationUpdatedAt).toISOString() : null,
          };
    }
  }

  return {
    ...booking,
    isEmergency:
      booking.subStatus === 'emergency_admin_dispatch' ||
      booking.subStatus === 'emergency_dispatched' ||
      Boolean((booking.workflowState as any)?.isEmergency),
    workerLiveLocation,
    otpRecord: booking.otpRecord
      ? {
          expiresAt: booking.otpRecord.expiresAt,
          verifiedAt: booking.otpRecord.verifiedAt,
          attempts: booking.otpRecord.attempts,
          maxAttempts: booking.otpRecord.maxAttempts,
          lockedUntil: booking.otpRecord.lockedUntil,
          otp: otpPlain,
        }
      : null,
    customer: booking.customer
      ? {
          id: booking.customer.id,
          fullName:
            (showCustomerContact && typeof booking.addressComponents?.contactName === 'string' && booking.addressComponents.contactName.trim()) ||
            booking.customer.fullName,
          phone: showCustomerContact
            ? ((typeof booking.addressComponents?.contactPhone === 'string' && booking.addressComponents.contactPhone.trim()) ||
              booking.customer.phone)
            : null,
        }
      : undefined,
    assignedWorker: booking.assignedWorker
      ? {
          id: booking.assignedWorker.id,
          workerCode: booking.assignedWorker.workerCode,
          ratingAvg: booking.assignedWorker.ratingAvg,
          ratingCount: booking.assignedWorker.ratingCount,
          completedBookingsCount: booking.assignedWorker.completedBookingsCount,
          user: booking.assignedWorker.user
            ? {
                id: booking.assignedWorker.user.id,
                fullName: booking.assignedWorker.user.fullName,
                avatarUrl: booking.assignedWorker.user.avatarUrl || null,
                phone: showWorkerContact ? booking.assignedWorker.user.phone : null,
              }
            : undefined,
        }
      : null,
  };
}

bookingRouter.post(
  '/',
  requireRole(UserRole.CUSTOMER, UserRole.B2B),
  bookingCreateLimiter,
  asyncHandler(async (req, res) => {
    const data = createBookingSchema.parse(req.body);
    const result = await createBooking(req.auth!.userId, data);
    const sanitized = sanitizeBookingForViewer(result.booking, req.auth!.userId, req.auth!.role);
    res.status(result.deduplicated ? 200 : 201).json({
      booking: sanitized,
      deduplicated: result.deduplicated,
    });
  })
);

bookingRouter.get(
  '/',
  requireRole(UserRole.CUSTOMER, UserRole.B2B),
  asyncHandler(async (req, res) => {
    const rawLimit = Number(req.query.limit);
    const take = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(100, Math.floor(rawLimit)) : 40;
    const isSummary = req.query.summary === '1';

    if (isSummary) {
      const bookings = await prisma.booking.findMany({
        where: { customerId: req.auth!.userId },
        select: {
          id: true,
          bookingCode: true,
          status: true,
          city: true,
          createdAt: true,
          updatedAt: true,
          service: { select: { id: true, name: true } },
          assignedWorker: {
            select: {
              id: true,
              user: { select: { fullName: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take,
      });
      res.json({ bookings });
      return;
    }

    const bookings = await prisma.booking.findMany({
      where: { customerId: req.auth!.userId },
      include: {
        service: true,
        category: true,
        requiredSkill: true,
        assignedWorker: {
          include: { user: { select: { id: true, fullName: true, phone: true } } },
        },
        matchingSession: true,
        otpRecord: true,
        quotations: { orderBy: { version: 'desc' } },
        proofs: { orderBy: { createdAt: 'asc' } },
        payments: { orderBy: { createdAt: 'desc' } },
        review: true,
        cancellation: true,
        warranty: { include: { claims: { orderBy: { createdAt: 'desc' } } } },
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
      take,
    });

    res.json({
      bookings: bookings.map((b) => sanitizeBookingForViewer(b, req.auth!.userId, req.auth!.role)),
    });
  })
);

// Complaints (placed before /:id so 'complaints' isn't captured as :id)
bookingRouter.get(
  '/complaints/mine',
  asyncHandler(async (req, res) => {
    const complaints = await prisma.supportComplaint.findMany({
      where: { reporterId: req.auth!.userId },
      include: {
        booking: { select: { id: true, bookingCode: true, service: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ complaints });
  })
);

const complaintSchema = z.object({
  bookingId: z.string().uuid().optional(),
  category: z.string().trim().min(2).max(60),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  subject: z.string().trim().min(4).max(150),
  description: z.string().trim().min(5).max(2000),
});

bookingRouter.post(
  '/complaints',
  asyncHandler(async (req, res) => {
    const data = complaintSchema.parse(req.body);
    let againstWorkerId: string | null = null;
    if (data.bookingId) {
      const b = await prisma.booking.findUnique({ where: { id: data.bookingId } });
      if (!b) throw new AppError(404, 'Booking not found', 'BOOKING_NOT_FOUND');
      againstWorkerId = b.assignedWorkerId ?? null;
    }

    const complaint = await prisma.supportComplaint.create({
      data: {
        complaintCode: `CMP-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        bookingId: data.bookingId ?? null,
        reporterId: req.auth!.userId,
        againstWorkerId,
        category: data.category,
        priority: data.priority,
        subject: data.subject,
        description: data.description,
      },
    });
    res.status(201).json({ complaint });
  })
);

bookingRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const bookingId = String(req.params.id);
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        service: true,
        category: true,
        requiredSkill: true,
        customer: { select: { id: true, fullName: true, phone: true } },
        assignedWorker: {
          include: { user: { select: { id: true, fullName: true, phone: true } } },
        },
        supervisedJunior: {
          include: { user: { select: { id: true, fullName: true } } },
        },
        matchingSession: true,
        otpRecord: true,
        quotations: { orderBy: { version: 'desc' } },
        proofs: { orderBy: { createdAt: 'asc' } },
        payments: { orderBy: { createdAt: 'desc' } },
        earningLedger: true,
        review: true,
        cancellation: true,
        warranty: { include: { claims: { orderBy: { createdAt: 'desc' } } } },
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!booking) throw new AppError(404, 'Booking not found', 'BOOKING_NOT_FOUND');
    const isAllowed =
      req.auth!.role === UserRole.ADMIN ||
      booking.customerId === req.auth!.userId ||
      booking.assignedWorker?.userId === req.auth!.userId;
    if (!isAllowed) {
      throw new AppError(403, 'You do not have permission to view this booking', 'FORBIDDEN');
    }

    res.json({ booking: sanitizeBookingForViewer(booking, req.auth!.userId, req.auth!.role) });
  })
);

bookingRouter.post(
  '/:id/cancel',
  asyncHandler(async (req, res) => {
    const schema = z.object({ reason: z.string().trim().min(3).max(500).default('Cancelled by user') });
    const { reason } = schema.parse(req.body || {});
    const result = await cancelBooking({
      bookingId: String(req.params.id),
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      reason,
    });
    res.json(result);
  })
);

bookingRouter.post(
  '/:id/reassign',
  requireRole(UserRole.CUSTOMER, UserRole.B2B, UserRole.ADMIN),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      scheduledStartAt: z.string().datetime().optional(),
      targetWorkerId: z.string().uuid().optional(),
    });
    const data = schema.parse(req.body || {});
    const updated = await reassignOrRescheduleAdvanceBooking({
      bookingId: String(req.params.id),
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      scheduledStartAt: data.scheduledStartAt,
      targetWorkerId: data.targetWorkerId,
    });
    res.json({ booking: updated });
  })
);

bookingRouter.post(
  '/:id/convert-to-advance',
  requireRole(UserRole.CUSTOMER, UserRole.B2B),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      scheduledStartAt: z.string().datetime(),
      preferredWorkerId: z.string().uuid().optional(),
    });
    const data = schema.parse(req.body);
    const oldBooking = await prisma.booking.findUnique({
      where: { id: String(req.params.id) },
      include: { service: true },
    });
    if (!oldBooking || oldBooking.customerId !== req.auth!.userId) {
      throw new AppError(404, 'Booking not found', 'BOOKING_NOT_FOUND');
    }
    if (oldBooking.bookingMode !== BookingMode.FAST || oldBooking.status !== BookingStatus.NO_WORKER_FOUND) {
      throw new AppError(409, 'Only expired FAST bookings can be converted explicitly to ADVANCE', 'INVALID_STATE');
    }

    const result = await createBooking(req.auth!.userId, {
      serviceSlugOrId: oldBooking.serviceId,
      bookingMode: BookingMode.ADVANCE,
      serviceTier: oldBooking.serviceTier === 'premium' ? 'premium' : 'standard',
      city: oldBooking.city,
      address: oldBooking.address,
      landmark: oldBooking.landmark ?? undefined,
      latitude: oldBooking.latitude,
      longitude: oldBooking.longitude,
      problemDescription: oldBooking.problemDescription,
      serviceRequirements: (oldBooking.serviceRequirements as Record<string, unknown>) ?? undefined,
      requirementsDelta: oldBooking.requirementsDelta,
      scheduledStartAt: data.scheduledStartAt,
      preferredWorkerId: data.preferredWorkerId,
    });

    res.status(201).json({
      booking: sanitizeBookingForViewer(result.booking, req.auth!.userId, req.auth!.role),
      previousBookingCode: oldBooking.bookingCode,
    });
  })
);

bookingRouter.post(
  '/:id/otp/regenerate',
  requireRole(UserRole.CUSTOMER, UserRole.B2B),
  asyncHandler(async (req, res) => {
    const result = await regenerateBookingOtp(req.auth!.userId, String(req.params.id));
    res.json(result);
  })
);

bookingRouter.get(
  '/:id/invoice',
  asyncHandler(async (req, res) => {
    const invoice = await getBookingInvoiceData({
      bookingId: String(req.params.id),
      requesterId: req.auth!.userId,
      requesterRole: req.auth!.role,
    });
    res.json({ invoice });
  })
);

bookingRouter.post(
  '/:id/quotations/:quoteId/decide',
  requireRole(UserRole.CUSTOMER, UserRole.B2B),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      decision: z.enum(['APPROVED', 'REJECTED']),
      note: z.string().trim().max(500).optional(),
    });
    const data = schema.parse(req.body);
    const result = await decideExtraWorkQuotation({
      customerId: req.auth!.userId,
      bookingId: String(req.params.id),
      quotationId: String(req.params.quoteId),
      decision: data.decision,
      note: data.note,
    });
    res.json(result);
  })
);

bookingRouter.post(
  '/:id/validate-coupon',
  requireRole(UserRole.CUSTOMER, UserRole.B2B),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      code: z.string().trim().min(1).max(40),
    });
    const data = schema.parse(req.body);
    const result = await validateCouponForBooking({
      code: data.code,
      customerId: req.auth!.userId,
      bookingId: String(req.params.id),
    });
    res.json(result);
  })
);

bookingRouter.post(
  '/:id/demo-payment',
  requireRole(UserRole.CUSTOMER, UserRole.B2B),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      method: z.nativeEnum(DemoPaymentMethod),
      simulateOutcome: z.enum(['SUCCESS', 'FAIL']).default('SUCCESS'),
      failureReason: z.string().trim().max(300).optional(),
      couponCode: z.string().trim().max(40).optional(),
    });
    const data = schema.parse(req.body);
    const result = await processDemoPayment({
      customerId: req.auth!.userId,
      bookingId: String(req.params.id),
      method: data.method,
      simulateOutcome: data.simulateOutcome,
      failureReason: data.failureReason,
      couponCode: data.couponCode,
    });
    res.json({
      isDemo: true,
      ...result,
    });
  })
);

bookingRouter.post(
  '/:id/review',
  requireRole(UserRole.CUSTOMER, UserRole.B2B),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      rating: z.number().int().min(1).max(5),
      comment: z.string().trim().max(1000).optional(),
      tipAmount: z.number().int().min(0).max(10000).optional(),
    });
    const data = schema.parse(req.body);
    const review = await submitBookingReview({
      customerId: req.auth!.userId,
      bookingId: String(req.params.id),
      rating: data.rating,
      comment: data.comment,
      tipAmount: data.tipAmount ?? 0,
    });
    res.status(201).json({ review });
  })
);

bookingRouter.get(
  '/:id/warranty',
  asyncHandler(async (req, res) => {
    const warranty = await getBookingWarranty({
      bookingId: String(req.params.id),
      requesterId: req.auth!.userId,
      requesterRole: req.auth!.role,
    });
    res.json({ warranty });
  })
);

bookingRouter.post(
  '/:id/warranty-claim',
  requireRole(UserRole.CUSTOMER, UserRole.B2B),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      claimType: z.enum(['REWORK', 'DAMAGE_COVER']).default('REWORK'),
      description: z.string().trim().min(10).max(1000),
      claimedAmountInr: z.number().int().min(0).max(100000).optional(),
      evidenceUrls: z.array(z.string().trim().max(500)).max(5).optional(),
    });
    const data = schema.parse(req.body);
    const claim = await createWarrantyClaim({
      bookingId: String(req.params.id),
      customerId: req.auth!.userId,
      claimType: data.claimType,
      description: data.description,
      claimedAmountInr: data.claimedAmountInr,
      evidenceUrls: data.evidenceUrls,
    });
    res.status(201).json({ claim });
  })
);
