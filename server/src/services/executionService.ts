import crypto from 'node:crypto';
import {
  BookingMode,
  BookingPaymentStatus,
  BookingStatus,
  DemoPaymentMethod,
  DemoPaymentPurpose,
  DemoPaymentStatus,
  NotificationPriority,
  Prisma,
  QuotationStatus,
  SkillApprovalStatus,
  UserRole,
  WalletTransactionType,
  WorkerLevel,
} from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { getCommercialConfig, getMatchingConfig } from './configService.js';
import { invalidateWorkerAccessCache } from './permissionService.js';
import { haversineDistanceKm, maskCustomerArea } from './geoService.js';
import { enqueueNotificationOutbox, flushNotificationOutbox } from './outboxService.js';
import { emitToRoom } from './realtime.js';
import { broadcastWorkerLocationToActiveBookings } from './presenceService.js';
import {
  chargeCompulsoryVisitingFee,
  getOrCreateCustomerWallet,
  VISITING_FEE_CANCEL_SUBSTATUSES,
} from './walletService.js';

function getOtpKey(): Buffer {
  return crypto.createHash('sha256').update(env.jwtSecret).digest();
}

function hashOtp(bookingId: string, otp: string): string {
  return crypto.createHmac('sha256', getOtpKey()).update(`${bookingId}:${otp}`).digest('hex');
}

function encryptOtp(otp: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getOtpKey(), iv);
  const encrypted = Buffer.concat([cipher.update(otp, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptOtpForCustomer(encrypted: string): string {
  const [ivHex, tagHex, dataHex] = encrypted.split(':');
  const decipher = crypto.createDecipheriv('aes-256-gcm', getOtpKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const plain = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return plain.toString('utf8');
}

async function assertAssignedWorkerOwnsBooking(workerUserId: string, bookingId: string) {
  const profile = await prisma.workerProfile.findUnique({
    where: { userId: workerUserId },
    include: { user: { select: { id: true, fullName: true } } },
  });
  if (!profile) throw new AppError(404, 'Worker profile not found', 'PROFILE_NOT_FOUND');

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { service: true, category: true },
  });
  if (!booking) throw new AppError(404, 'Booking not found', 'BOOKING_NOT_FOUND');
  if (booking.assignedWorkerId !== profile.id) {
    throw new AppError(403, 'This booking is not assigned to you', 'FORBIDDEN');
  }
  return { profile, booking };
}

export async function transitionWorkerArrivalStage(params: {
  workerUserId: string;
  bookingId: string;
  stage: 'EN_ROUTE' | 'ARRIVED';
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
}) {
  const { profile, booking } = await assertAssignedWorkerOwnsBooking(params.workerUserId, params.bookingId);
  const [commercialCfg, matchingCfg] = await Promise.all([getCommercialConfig(), getMatchingConfig()]);
  const now = new Date();

  const hasValidIncomingCoords =
    typeof params.latitude === 'number' &&
    typeof params.longitude === 'number' &&
    Number.isFinite(params.latitude) &&
    Number.isFinite(params.longitude) &&
    (typeof params.accuracyMeters !== 'number' || params.accuracyMeters <= (matchingCfg.maxLocationAccuracyM || 5000));

  let activeLat = profile.latitude;
  let activeLng = profile.longitude;
  let activeAccuracy = profile.locationAccuracyM;
  let activePermission = profile.locationPermissionState;

  if (hasValidIncomingCoords && profile.locationPermissionState !== 'denied') {
    const updatedProfile = await prisma.workerProfile.update({
      where: { id: profile.id },
      data: {
        latitude: params.latitude,
        longitude: params.longitude,
        locationAccuracyM: params.accuracyMeters ?? null,
        locationUpdatedAt: now,
        locationPermissionState: 'granted',
        lastHeartbeatAt: now,
      },
    });
    activeLat = updatedProfile.latitude;
    activeLng = updatedProfile.longitude;
    activeAccuracy = updatedProfile.locationAccuracyM;
    activePermission = updatedProfile.locationPermissionState;
  } else if (
    profile.latitude != null &&
    profile.longitude != null &&
    profile.locationPermissionState !== 'denied' &&
    profile.locationPermissionState !== 'unavailable'
  ) {
    // Refresh timestamp when worker actively updates travel/arrival stage with valid profile location
    await prisma.workerProfile.update({
      where: { id: profile.id },
      data: { locationUpdatedAt: now, lastHeartbeatAt: now },
    });
  }

  const broadcastStageLocation = async () => {
    if (
      activeLat != null &&
      activeLng != null &&
      activePermission !== 'denied' &&
      activePermission !== 'unavailable'
    ) {
      await broadcastWorkerLocationToActiveBookings(profile.id, {
        status: 'LIVE',
        latitude: activeLat,
        longitude: activeLng,
        accuracyMeters: activeAccuracy ?? null,
      }).catch(() => { });
    }
  };

  if (params.stage === 'EN_ROUTE') {
    if (
      !([BookingStatus.ACCEPTED, BookingStatus.CONFIRMED, BookingStatus.ASSIGNED] as BookingStatus[]).includes(
        booking.status
      )
    ) {
      throw new AppError(409, `Cannot mark En Route from status ${booking.status}`, 'INVALID_STATE');
    }
    const updated = await prisma.$transaction(async (tx) => {
      const b = await tx.booking.update({
        where: { id: booking.id },
        data: { status: BookingStatus.EN_ROUTE, enRouteAt: now },
      });
      await tx.bookingStatusHistory.create({
        data: {
          bookingId: booking.id,
          fromStatus: booking.status,
          toStatus: BookingStatus.EN_ROUTE,
          actorId: params.workerUserId,
          actorRole: 'WORKER',
          note: `${profile.user.fullName} is on the way`,
        },
      });
      await enqueueNotificationOutbox(
        {
          userId: booking.customerId,
          bookingId: booking.id,
          eventType: 'booking:status_updated',
          room: `user:${booking.customerId}`,
          priority: NotificationPriority.NORMAL,
          title: 'Worker En Route',
          message: `${profile.user.fullName} is on the way for ${booking.service.name} (${booking.bookingCode}).`,
          payload: { bookingId: booking.id, status: BookingStatus.EN_ROUTE, enRouteAt: now.toISOString() },
          dedupeKey: `enroute:${booking.id}`,
        },
        tx
      );
      return b;
    });
    await flushNotificationOutbox();
    await broadcastStageLocation();
    return updated;
  }

  // ARRIVED -> Generate server-side OTP & notify customer (IMPORTANT priority)
  if (
    !(
      [BookingStatus.ACCEPTED, BookingStatus.CONFIRMED, BookingStatus.ASSIGNED, BookingStatus.EN_ROUTE] as BookingStatus[]
    ).includes(booking.status)
  ) {
    throw new AppError(409, `Cannot mark Arrived from status ${booking.status}`, 'INVALID_STATE');
  }

  const otpPlain = String(crypto.randomInt(1000, 10000));
  const otpHash = hashOtp(booking.id, otpPlain);
  const otpEncrypted = encryptOtp(otpPlain);
  const expiresAt = new Date(now.getTime() + commercialCfg.otpExpiryMin * 60 * 1000);

  const updated = await prisma.$transaction(async (tx) => {
    await tx.bookingOtpRecord.upsert({
      where: { bookingId: booking.id },
      update: {
        otpHash,
        otpEncrypted,
        attempts: 0,
        maxAttempts: commercialCfg.otpMaxAttempts,
        lockedUntil: null,
        expiresAt,
        verifiedAt: null,
      },
      create: {
        bookingId: booking.id,
        otpHash,
        otpEncrypted,
        maxAttempts: commercialCfg.otpMaxAttempts,
        expiresAt,
      },
    });

    const b = await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: BookingStatus.ARRIVED,
        arrivedAt: now,
        workerContactUnlocked: true,
        customerContactUnlocked: true,
      },
    });

    await tx.bookingStatusHistory.create({
      data: {
        bookingId: booking.id,
        fromStatus: booking.status,
        toStatus: BookingStatus.ARRIVED,
        actorId: params.workerUserId,
        actorRole: 'WORKER',
        note: 'Worker arrived; Service OTP generated for customer verification',
      },
    });

    await enqueueNotificationOutbox(
      {
        userId: booking.customerId,
        bookingId: booking.id,
        eventType: 'booking:otp_ready',
        room: `user:${booking.customerId}`,
        priority: NotificationPriority.HIGH,
        title: 'Worker Arrived — Share Service OTP',
        message: `${profile.user.fullName} has arrived for ${booking.service.name}. Open your booking to share the Service OTP (${otpPlain}) to begin work.`,
        actionUrl: '/customer/bookings',
        payload: {
          bookingId: booking.id,
          bookingCode: booking.bookingCode,
          status: BookingStatus.ARRIVED,
          otpAvailable: true,
        },
        dedupeKey: `arrived_otp:${booking.id}`,
      },
      tx
    );

    return b;
  });

  await flushNotificationOutbox();
  await broadcastStageLocation();
  return updated;
}

export async function verifyBookingOtp(params: {
  workerUserId: string;
  bookingId: string;
  otp: string;
  autoStart?: boolean;
}) {
  const { booking } = await assertAssignedWorkerOwnsBooking(params.workerUserId, params.bookingId);
  if (booking.status !== BookingStatus.ARRIVED) {
    throw new AppError(409, 'Worker must be ARRIVED before verifying Service OTP', 'INVALID_STATE');
  }

  const now = new Date();
  const record = await prisma.bookingOtpRecord.findUnique({ where: { bookingId: booking.id } });
  if (!record) {
    throw new AppError(404, 'OTP record not found for this booking', 'OTP_NOT_FOUND');
  }
  if (record.verifiedAt) {
    throw new AppError(409, 'OTP has already been verified', 'OTP_ALREADY_VERIFIED');
  }
  if (record.lockedUntil && record.lockedUntil > now) {
    throw new AppError(429, 'Too many failed OTP attempts. Please try again later or ask customer to regenerate OTP.', 'OTP_LOCKED');
  }
  if (record.expiresAt <= now) {
    throw new AppError(400, 'Service OTP has expired. Customer can regenerate a fresh OTP.', 'OTP_EXPIRED');
  }

  const candidateHash = hashOtp(booking.id, params.otp.trim());
  const matches = crypto.timingSafeEqual(
    Buffer.from(candidateHash, 'hex'),
    Buffer.from(record.otpHash, 'hex')
  );

  if (!matches) {
    const nextAttempts = record.attempts + 1;
    const lockedUntil = nextAttempts >= record.maxAttempts ? new Date(now.getTime() + 5 * 60 * 1000) : null;
    await prisma.bookingOtpRecord.update({
      where: { id: record.id },
      data: {
        attempts: nextAttempts,
        ...(lockedUntil ? { lockedUntil } : {}),
      },
    });
    throw new AppError(
      400,
      lockedUntil
        ? 'Maximum OTP attempts exceeded. Locked for 5 minutes.'
        : `Invalid Service OTP (${record.maxAttempts - nextAttempts} attempts remaining).`,
      lockedUntil ? 'OTP_LOCKED' : 'INVALID_OTP'
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.bookingOtpRecord.update({
      where: { id: record.id },
      data: { verifiedAt: now },
    });

    const targetStatus = params.autoStart ? BookingStatus.IN_PROGRESS : BookingStatus.OTP_VERIFIED;

    const b = await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: targetStatus,
        otpVerifiedAt: now,
        ...(params.autoStart ? { startedAt: now } : {}),
      },
    });

    await tx.bookingStatusHistory.create({
      data: {
        bookingId: booking.id,
        fromStatus: BookingStatus.ARRIVED,
        toStatus: targetStatus,
        actorId: params.workerUserId,
        actorRole: 'WORKER',
        note: params.autoStart ? 'Service OTP verified & work started' : 'Service OTP verified on backend',
      },
    });

    await enqueueNotificationOutbox(
      {
        userId: booking.customerId,
        bookingId: booking.id,
        eventType: 'booking:status_updated',
        room: `user:${booking.customerId}`,
        priority: NotificationPriority.HIGH,
        title: params.autoStart ? 'Doorstep Entry Authorized!' : 'Service OTP Verified',
        message: params.autoStart
          ? `Doorstep entry authorized for ${booking.service.name} (${booking.bookingCode}). Service work has started.`
          : `OTP verified for ${booking.service.name} (${booking.bookingCode}). Service can now begin.`,
        payload: { bookingId: booking.id, status: targetStatus },
        dedupeKey: `otp_verified:${booking.id}`,
      },
      tx
    );

    return b;
  });

  await flushNotificationOutbox();
  return updated;
}

export async function regenerateBookingOtp(customerId: string, bookingId: string) {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!booking) throw new AppError(404, 'Booking not found', 'BOOKING_NOT_FOUND');
  if (booking.customerId !== customerId) throw new AppError(403, 'Forbidden', 'FORBIDDEN');
  if (booking.status !== BookingStatus.ARRIVED) {
    throw new AppError(409, 'OTP can only be regenerated while worker is ARRIVED', 'INVALID_STATE');
  }

  const cfg = await getCommercialConfig();
  const otpPlain = String(crypto.randomInt(1000, 10000));
  const expiresAt = new Date(Date.now() + cfg.otpExpiryMin * 60 * 1000);

  await prisma.bookingOtpRecord.upsert({
    where: { bookingId },
    update: {
      otpHash: hashOtp(bookingId, otpPlain),
      otpEncrypted: encryptOtp(otpPlain),
      attempts: 0,
      lockedUntil: null,
      expiresAt,
      verifiedAt: null,
    },
    create: {
      bookingId,
      otpHash: hashOtp(bookingId, otpPlain),
      otpEncrypted: encryptOtp(otpPlain),
      maxAttempts: cfg.otpMaxAttempts,
      expiresAt,
    },
  });

  return { otp: otpPlain, expiresAt: expiresAt.toISOString() };
}

export async function startBookingExecution(params: {
  workerUserId: string;
  bookingId: string;
  workflowState?: Record<string, unknown>;
}) {
  const { booking } = await assertAssignedWorkerOwnsBooking(params.workerUserId, params.bookingId);
  if (booking.status === BookingStatus.IN_PROGRESS) {
    if (params.workflowState) {
      return updateBookingWorkflowState({
        workerUserId: params.workerUserId,
        bookingId: params.bookingId,
        workflowState: params.workflowState,
      });
    }
    return booking;
  }
  if (booking.status !== BookingStatus.OTP_VERIFIED) {
    throw new AppError(
      403,
      'Service cannot start until customer Service OTP is verified',
      'OTP_VERIFICATION_REQUIRED'
    );
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const mergedState = {
      ...((booking.workflowState as Record<string, unknown>) || {}),
      ...(params.workflowState || {}),
    };

    const b = await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: BookingStatus.IN_PROGRESS,
        startedAt: now,
        workflowState: mergedState as Prisma.InputJsonValue,
      },
    });

    await tx.bookingStatusHistory.create({
      data: {
        bookingId: booking.id,
        fromStatus: BookingStatus.OTP_VERIFIED,
        toStatus: BookingStatus.IN_PROGRESS,
        actorId: params.workerUserId,
        actorRole: 'WORKER',
        note: 'Service work started',
      },
    });

    await enqueueNotificationOutbox(
      {
        userId: booking.customerId,
        bookingId: booking.id,
        eventType: 'booking:status_updated',
        room: `user:${booking.customerId}`,
        priority: NotificationPriority.NORMAL,
        title: 'Service Started',
        message: `Work has started on ${booking.service.name} (${booking.bookingCode}).`,
        payload: { bookingId: booking.id, status: BookingStatus.IN_PROGRESS },
        dedupeKey: `started:${booking.id}`,
      },
      tx
    );

    return b;
  });

  await flushNotificationOutbox();
  return updated;
}

export async function uploadBookingProof(params: {
  workerUserId: string;
  bookingId: string;
  stage: 'BEFORE_SERVICE' | 'AFTER_SERVICE' | 'INSPECTION' | 'EXTRA_WORK';
  imageUrl: string;
  caption?: string;
}) {
  const { booking } = await assertAssignedWorkerOwnsBooking(params.workerUserId, params.bookingId);
  if (
    !([BookingStatus.OTP_VERIFIED, BookingStatus.IN_PROGRESS, BookingStatus.COMPLETED] as BookingStatus[]).includes(
      booking.status
    )
  ) {
    throw new AppError(409, 'Photos can only be uploaded after OTP verification during service execution', 'INVALID_STATE');
  }

  if (params.stage === 'AFTER_SERVICE' && booking.status === BookingStatus.OTP_VERIFIED) {
    throw new AppError(
      400,
      'Start the doorstep service first before uploading the After-Service photo.',
      'START_SERVICE_FIRST'
    );
  }

  const wfCfg = (booking.service.workflowConfig as { requiresBeforePhoto?: boolean } | null) || {};
  if (params.stage === 'AFTER_SERVICE' && wfCfg.requiresBeforePhoto) {
    const hasBefore = await prisma.bookingProof.findFirst({
      where: { bookingId: booking.id, stage: 'BEFORE_SERVICE' },
      select: { id: true },
    });
    if (!hasBefore) {
      throw new AppError(
        400,
        'Upload the Before-Service photo first before taking the After-Service photo.',
        'BEFORE_PHOTO_REQUIRED_FIRST'
      );
    }
  }

  const proof = await prisma.bookingProof.create({
    data: {
      bookingId: booking.id,
      uploadedById: params.workerUserId,
      stage: params.stage,
      imageUrl: params.imageUrl,
      caption: params.caption,
    },
  });

  emitToRoom(`booking:${booking.id}`, 'booking:status_updated', {
    bookingId: booking.id,
    proofStage: params.stage,
    proofId: proof.id,
  });
  emitToRoom(`user:${booking.customerId}`, 'booking:status_updated', {
    bookingId: booking.id,
    proofStage: params.stage,
    proofId: proof.id,
  });

  return proof;
}

export async function deleteBookingProof(params: {
  workerUserId: string;
  bookingId: string;
  proofId: string;
}) {
  const { booking } = await assertAssignedWorkerOwnsBooking(params.workerUserId, params.bookingId);
  if (!([BookingStatus.OTP_VERIFIED, BookingStatus.IN_PROGRESS] as BookingStatus[]).includes(booking.status)) {
    throw new AppError(409, 'Photos can only be changed while service is in progress.', 'INVALID_STATE');
  }

  const proof = await prisma.bookingProof.findUnique({ where: { id: params.proofId } });
  if (!proof || proof.bookingId !== booking.id) {
    throw new AppError(404, 'Proof photo not found on this booking.', 'NOT_FOUND');
  }

  await prisma.bookingProof.delete({ where: { id: proof.id } });

  emitToRoom(`booking:${booking.id}`, 'booking:status_updated', {
    bookingId: booking.id,
    proofRemovedId: proof.id,
  });
  emitToRoom(`user:${booking.customerId}`, 'booking:status_updated', {
    bookingId: booking.id,
    proofRemovedId: proof.id,
  });

  return { ok: true, deletedId: proof.id };
}

export async function updateBookingWorkflowState(params: {
  workerUserId: string;
  bookingId: string;
  workflowState: Record<string, unknown>;
}) {
  const { booking } = await assertAssignedWorkerOwnsBooking(params.workerUserId, params.bookingId);
  const merged = {
    ...((booking.workflowState as Record<string, unknown>) || {}),
    ...params.workflowState,
  };
  return prisma.booking.update({
    where: { id: booking.id },
    data: { workflowState: merged as Prisma.InputJsonValue },
  });
}

export async function submitExtraWorkQuotation(params: {
  workerUserId: string;
  bookingId: string;
  reason: string;
  items: Array<{ label: string; category: 'PART' | 'LABOUR' | 'OTHER'; amount: number }>;
  evidenceUrls?: string[];
}) {
  const { booking } = await assertAssignedWorkerOwnsBooking(params.workerUserId, params.bookingId);
  if (!([BookingStatus.OTP_VERIFIED, BookingStatus.IN_PROGRESS] as BookingStatus[]).includes(booking.status)) {
    throw new AppError(409, 'Extra-work quotations can only be submitted during active execution after OTP verification', 'INVALID_STATE');
  }
  if (params.items.length === 0) {
    throw new AppError(400, 'At least one itemized charge is required', 'INVALID_ITEMS');
  }

  const extraAmount = params.items.reduce((sum, item) => sum + Math.round(item.amount), 0);
  if (extraAmount <= 0) {
    throw new AppError(400, 'Extra work amount must be greater than zero', 'INVALID_AMOUNT');
  }

  const quote = await prisma.$transaction(async (tx) => {
    // Supersede any existing PENDING quote; approved quotes are immutable!
    await tx.bookingQuotation.updateMany({
      where: { bookingId: booking.id, status: QuotationStatus.PENDING },
      data: { status: QuotationStatus.SUPERSEDED },
    });

    const prevCount = await tx.bookingQuotation.count({ where: { bookingId: booking.id } });
    const originalAmount = booking.totalAmount - booking.extraWorkAmount;
    const revisedTotal = booking.totalAmount + extraAmount;

    const created = await tx.bookingQuotation.create({
      data: {
        bookingId: booking.id,
        version: prevCount + 1,
        reason: params.reason,
        items: params.items as unknown as Prisma.InputJsonValue,
        originalAmount,
        extraAmount,
        revisedTotal,
        evidenceUrls: (params.evidenceUrls ?? []) as Prisma.InputJsonValue,
        status: QuotationStatus.PENDING,
        createdById: params.workerUserId,
      },
    });

    await enqueueNotificationOutbox(
      {
        userId: booking.customerId,
        bookingId: booking.id,
        eventType: 'booking:quote_received',
        room: `user:${booking.customerId}`,
        priority: NotificationPriority.HIGH,
        title: 'Extra Work Approval Requested',
        message: `Additional ₹${extraAmount} requested for ${booking.service.name} (${params.reason}). Revised total: ₹${revisedTotal}. Approve or reject in your booking.`,
        actionUrl: '/customer/bookings',
        payload: {
          bookingId: booking.id,
          quotationId: created.id,
          version: created.version,
          extraAmount,
          revisedTotal,
          reason: params.reason,
        },
        dedupeKey: `quote_received:${created.id}`,
      },
      tx
    );

    return created;
  });

  await flushNotificationOutbox();
  return quote;
}

export const PLATFORM_VISITING_FEE = 199;

export async function decideExtraWorkQuotation(params: {
  customerId: string;
  bookingId: string;
  quotationId: string;
  decision: 'APPROVED' | 'REJECTED';
  note?: string;
}) {
  const now = new Date();
  const decided = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${params.bookingId} FOR UPDATE`;
    const booking = await tx.booking.findUnique({
      where: { id: params.bookingId },
      include: { assignedWorker: true, service: true },
    });
    if (!booking) throw new AppError(404, 'Booking not found', 'BOOKING_NOT_FOUND');
    if (booking.customerId !== params.customerId) throw new AppError(403, 'Forbidden', 'FORBIDDEN');

    const quote = await tx.bookingQuotation.findFirst({
      where: { id: params.quotationId, bookingId: booking.id },
    });
    if (!quote) throw new AppError(404, 'Quotation not found', 'NOT_FOUND');
    if (quote.status !== QuotationStatus.PENDING) {
      throw new AppError(409, `Quotation is already ${quote.status} and cannot be altered`, 'QUOTATION_IMMUTABLE');
    }

    const updatedQuote = await tx.bookingQuotation.update({
      where: { id: quote.id },
      data: {
        status: params.decision as QuotationStatus,
        decidedById: params.customerId,
        decisionNote: params.note,
        decidedAt: now,
      },
    });

    if (params.decision === 'APPROVED') {
      await tx.booking.update({
        where: { id: booking.id },
        data: {
          extraWorkAmount: booking.extraWorkAmount + quote.extraAmount,
          totalAmount: booking.totalAmount + quote.extraAmount,
        },
      });

      if (booking.assignedWorker) {
        await enqueueNotificationOutbox(
          {
            userId: booking.assignedWorker.userId,
            bookingId: booking.id,
            eventType: 'booking:quote_decided',
            room: `worker:${booking.assignedWorker.id}`,
            priority: NotificationPriority.HIGH,
            title: 'Extra Work Quote APPROVED',
            message: `Customer approved extra ₹${quote.extraAmount} (v${quote.version}). You may proceed with the approved extra work.`,
            payload: {
              bookingId: booking.id,
              quotationId: quote.id,
              decision: params.decision,
            },
            dedupeKey: `quote_decided:${quote.id}`,
          },
          tx
        );
      }

      return { quotation: updatedQuote, bookingCancelled: false, visitingFeeAmount: 0, walletPaid: 0, pendingDue: 0 };
    }

    // REJECTED -> Mandatory ₹199 Visiting Fee + Cancel booking (cancelled_visiting_fee) + 85% (₹169) worker credit
    const commercialCfg = await getCommercialConfig(tx);
    const feeInr = commercialCfg.arrivalCancelFeeInr ?? PLATFORM_VISITING_FEE;
    const workerSharePct = commercialCfg.arrivalFeeWorkerSharePct ?? 85;
    const feeResult = await chargeCompulsoryVisitingFee(tx, {
      booking,
      amountInr: feeInr,
      workerSharePct,
      descriptionPrefix: 'Platform Visiting Fee deducted (quotation declined)',
      paymentNote: `Mandatory ₹${feeInr} Platform Visiting Fee on extra-work quotation rejection`,
    });
    const { walletPaid, pendingDue: remainingDue, workerCredit: workerVisitingCredit } = feeResult;

    await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: BookingStatus.CANCELLED,
        subStatus: 'cancelled_visiting_fee',
        visitingFeeAmount: feeInr,
        totalAmount: feeInr,
        paymentStatus: remainingDue === 0 ? BookingPaymentStatus.PAID : BookingPaymentStatus.UNPAID,
        cancelledAt: now,
        cancellationReason: params.note || 'QUOTATION_REJECTED_VISITING_FEE',
      },
    });

    await tx.bookingCancellation.upsert({
      where: { bookingId: booking.id },
      update: {
        reason: params.note || 'Quotation declined — Platform Visiting Fee applied',
        cancellationFee: feeInr,
      },
      create: {
        bookingId: booking.id,
        cancelledById: params.customerId,
        cancelledByRole: 'CUSTOMER',
        reason: params.note || 'Quotation declined — Platform Visiting Fee applied',
        cancellationFee: feeInr,
        refundAmount: 0,
        refundStatus: 'NONE',
      },
    });

    await tx.bookingStatusHistory.create({
      data: {
        bookingId: booking.id,
        fromStatus: booking.status,
        toStatus: BookingStatus.CANCELLED,
        actorId: params.customerId,
        actorRole: 'CUSTOMER',
        note: `Quotation v${quote.version} declined -> cancelled_visiting_fee (₹${feeInr} visiting fee)`,
      },
    });

    if (booking.assignedWorkerId && booking.assignedWorker) {

      if (booking.bookingMode === BookingMode.FAST) {
        await tx.workerProfile.updateMany({
          where: { id: booking.assignedWorkerId, activeFastBookingId: booking.id },
          data: { isOccupied: false, activeFastBookingId: null },
        });
      }

      await enqueueNotificationOutbox(
        {
          userId: booking.assignedWorker.userId,
          bookingId: booking.id,
          eventType: 'booking:quote_decided',
          room: `worker:${booking.assignedWorker.id}`,
          priority: NotificationPriority.HIGH,
          title: 'Quotation Declined — Visiting Fee Credited',
          message: `Customer declined quote v${quote.version} for ${booking.bookingCode}. Booking closed with ₹${PLATFORM_VISITING_FEE} visiting fee; ₹${workerVisitingCredit} (85%) credited to your earnings.`,
          payload: {
            bookingId: booking.id,
            quotationId: quote.id,
            decision: params.decision,
            subStatus: 'cancelled_visiting_fee',
            workerNetAmount: workerVisitingCredit,
          },
          dedupeKey: `quote_decided:${quote.id}`,
        },
        tx
      );
    }

    await enqueueNotificationOutbox(
      {
        userId: booking.customerId,
        bookingId: booking.id,
        eventType: 'booking:status_updated',
        room: `user:${booking.customerId}`,
        priority: NotificationPriority.HIGH,
        title: 'Booking Cancelled — ₹199 Visiting Fee Applied',
        message:
          remainingDue === 0
            ? `Quote declined for ${booking.bookingCode}. ₹${PLATFORM_VISITING_FEE} Platform Visiting Fee deducted from your wallet.`
            : `Quote declined for ${booking.bookingCode}. ₹${walletPaid} deducted from wallet; please pay remaining ₹${remainingDue} visiting fee.`,
        payload: {
          bookingId: booking.id,
          status: BookingStatus.CANCELLED,
          subStatus: 'cancelled_visiting_fee',
          visitingFeeAmount: PLATFORM_VISITING_FEE,
          walletPaid,
          pendingDue: remainingDue,
        },
        dedupeKey: `visiting_fee_cust:${quote.id}`,
      },
      tx
    );

    return {
      quotation: updatedQuote,
      bookingCancelled: true,
      visitingFeeAmount: PLATFORM_VISITING_FEE,
      walletPaid,
      pendingDue: remainingDue,
    };
  });

  await flushNotificationOutbox();
  return decided;
}

export interface SeniorJuniorReviewInput {
  rating: number;
  tags?: string[];
  customNote?: string;
  recommendation: 'APPROVE' | 'HOLD_EXTENSION';
  extraJobsAdded?: number;
}

const MIN_SUPERVISED_SERVICES_FOR_SENIOR = 20;

async function applySupervisedCreditAndGate(
  tx: Prisma.TransactionClient,
  params: {
    booking: {
      id: string;
      bookingCode: string;
      categoryId: string;
      requiredSkillId: string;
      supervisedJuniorId: string | null;
      workflowState: unknown;
      service: { name: string };
      category?: { name: string } | null;
    };
    seniorProfile: {
      id: string;
      workerCode: string;
      user: { id: string; fullName: string };
    };
    juniorReview?: SeniorJuniorReviewInput;
  }
) {
  const { booking, seniorProfile, juniorReview } = params;
  const juniorProfileId = booking.supervisedJuniorId;
  if (!juniorProfileId) {
    return { updatedState: (booking.workflowState as Record<string, unknown>) || {}, promotedToSenior: false, heldExtension: false };
  }

  const juniorProfile = await tx.workerProfile.findUnique({
    where: { id: juniorProfileId },
    include: {
      user: { select: { id: true, fullName: true } },
      approvedSkills: {
        where: { approvalStatus: SkillApprovalStatus.ACTIVE },
        include: { skill: { include: { category: true } } },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!juniorProfile) {
    return { updatedState: (booking.workflowState as Record<string, unknown>) || {}, promotedToSenior: false, heldExtension: false };
  }

  const existingWf = (booking.workflowState as Record<string, unknown> | null) || {};
  const alreadyCredited = Boolean(existingWf.supervisedCreditApplied);

  // Locate target Junior skill: exact required skill -> same category Junior skill -> any active Junior skill
  const juniorSkills = juniorProfile.approvedSkills.filter((s) => s.currentLevel === WorkerLevel.JUNIOR);
  const categoryJuniorSkills = juniorSkills.filter((s) => s.skill.categoryId === booking.categoryId);
  const targetSkill =
    juniorSkills.find((s) => s.skillId === booking.requiredSkillId) ||
    categoryJuniorSkills[0] ||
    juniorSkills[0] ||
    juniorProfile.approvedSkills[0] ||
    null;

  let currentCompleted = targetSkill?.supervisedJobsCompleted ?? 0;
  let currentRequired = Math.max(
    MIN_SUPERVISED_SERVICES_FOR_SENIOR,
    targetSkill?.supervisedJobsRequired || MIN_SUPERVISED_SERVICES_FOR_SENIOR
  );

  if (targetSkill && targetSkill.currentLevel === WorkerLevel.JUNIOR && !alreadyCredited) {
    const updatedTarget = await tx.workerApprovedSkill.update({
      where: { id: targetSkill.id },
      data: {
        supervisedJobsCompleted: { increment: 1 },
        supervisedJobsRequired: currentRequired,
      },
    });
    currentCompleted = updatedTarget.supervisedJobsCompleted;
    currentRequired = Math.max(MIN_SUPERVISED_SERVICES_FOR_SENIOR, updatedTarget.supervisedJobsRequired || MIN_SUPERVISED_SERVICES_FOR_SENIOR);
  }

  let promotedToSenior = false;
  let heldExtension = false;
  const nextWf: Record<string, unknown> = {
    ...existingWf,
    supervisedCreditApplied: true,
    supervisedCreditServiceNumber: currentCompleted,
  };

  if (!juniorReview) {
    nextWf.juniorReviewPending = Boolean(!existingWf.juniorReview);
    await tx.booking.update({
      where: { id: booking.id },
      data: { workflowState: nextWf as Prisma.InputJsonValue },
    });

    if (nextWf.juniorReviewPending) {
      await enqueueNotificationOutbox(
        {
          userId: seniorProfile.user.id,
          bookingId: booking.id,
          eventType: 'booking:status_updated',
          room: `user:${seniorProfile.user.id}`,
          priority: NotificationPriority.HIGH,
          title: `Compulsory Review Pending · ${juniorProfile.user.fullName}`,
          message: `Please submit your compulsory review for Junior ${juniorProfile.user.fullName} on ${booking.service.name} (${booking.bookingCode}).`,
          actionUrl: '/worker/jobs?tab=completed',
          payload: { bookingId: booking.id, bookingCode: booking.bookingCode, juniorReviewPending: true },
          dedupeKey: `jr_review_pending:${booking.id}`,
        },
        tx
      );
    }

    return { updatedState: nextWf, promotedToSenior, heldExtension };
  }

  const sanitizedTags = Array.isArray(juniorReview.tags)
    ? juniorReview.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 12)
    : [];
  const customNote = (juniorReview.customNote || '').trim();
  const rating = Math.max(1, Math.min(5, Math.round(Number(juniorReview.rating) || 5)));
  const recommendation = juniorReview.recommendation === 'HOLD_EXTENSION' ? 'HOLD_EXTENSION' : 'APPROVE';
  const extraJobsAdded = recommendation === 'HOLD_EXTENSION' ? Math.max(1, Math.min(20, Math.round(Number(juniorReview.extraJobsAdded) || 5))) : 0;

  const reviewRecord = {
    rating,
    tags: sanitizedTags,
    customNote,
    recommendation,
    extraJobsAdded,
    reviewedBySeniorProfileId: seniorProfile.id,
    reviewedBySeniorName: seniorProfile.user.fullName,
    reviewedBySeniorCode: seniorProfile.workerCode,
    reviewedAt: new Date().toISOString(),
    serviceNumberAtReview: currentCompleted,
    targetRequiredAtReview: currentRequired,
  };

  nextWf.juniorReview = reviewRecord;
  nextWf.juniorReviewPending = false;

  const reviewNoteSummary = [
    `Service #${currentCompleted} (${booking.bookingCode}): ${rating}/5★`,
    sanitizedTags.length ? `[${sanitizedTags.join(', ')}]` : '',
    customNote ? `"${customNote}"` : '',
    recommendation === 'HOLD_EXTENSION' ? `HOLD +${extraJobsAdded} services` : 'APPROVED',
  ]
    .filter(Boolean)
    .join(' · ');

  if (targetSkill && targetSkill.currentLevel === WorkerLevel.JUNIOR) {
    if (recommendation === 'HOLD_EXTENSION') {
      heldExtension = true;
      const extendedRequired = Math.max(
        MIN_SUPERVISED_SERVICES_FOR_SENIOR,
        currentRequired + extraJobsAdded,
        currentCompleted + extraJobsAdded
      );
      await tx.workerApprovedSkill.update({
        where: { id: targetSkill.id },
        data: {
          supervisedJobsRequired: extendedRequired,
          mentorNotes: reviewNoteSummary,
        },
      });
      await tx.workerLevelHistory.create({
        data: {
          workerProfileId: juniorProfile.id,
          skillId: targetSkill.skillId,
          previousLevel: WorkerLevel.JUNIOR,
          newLevel: WorkerLevel.JUNIOR,
          reason: `Senior Review Hold (+${extraJobsAdded} supervised services -> ${extendedRequired} total required). ${reviewNoteSummary}`,
          changedById: seniorProfile.user.id,
        },
      });
      await enqueueNotificationOutbox(
        {
          userId: juniorProfile.user.id,
          bookingId: booking.id,
          eventType: 'worker:junior_review_hold',
          room: `user:${juniorProfile.user.id}`,
          priority: NotificationPriority.HIGH,
          title: `Senior Review Feedback · More Supervised Practice (+${extraJobsAdded})`,
          message: `Senior ${seniorProfile.user.fullName} reviewed ${booking.service.name} (#${currentCompleted}): ${rating}/5★. ${customNote || sanitizedTags.join(', ') || 'Work/behaviour improvement needed before Senior promotion.'} New target: ${currentCompleted}/${extendedRequired} services.`,
          actionUrl: '/worker/jobs?tab=supervised',
          payload: {
            bookingId: booking.id,
            bookingCode: booking.bookingCode,
            rating,
            tags: sanitizedTags,
            customNote,
            extendedRequired,
            completedCount: currentCompleted,
          },
          dedupeKey: `jr_hold:${booking.id}:${Date.now()}`,
        },
        tx
      );
    } else if (currentCompleted >= currentRequired) {
      promotedToSenior = true;
      const skillsToPromote = categoryJuniorSkills.length > 0 ? categoryJuniorSkills : [targetSkill];
      for (const sk of skillsToPromote) {
        await tx.workerApprovedSkill.update({
          where: { id: sk.id },
          data: {
            currentLevel: WorkerLevel.SENIOR,
            trainingCompleted: true,
            supervisedJobsCompleted: currentCompleted,
            supervisedJobsRequired: currentRequired,
            mentorNotes: reviewNoteSummary,
          },
        });
        await tx.workerLevelHistory.create({
          data: {
            workerProfileId: juniorProfile.id,
            skillId: sk.skillId,
            previousLevel: WorkerLevel.JUNIOR,
            newLevel: WorkerLevel.SENIOR,
            reason: `Promoted to SENIOR after ${currentCompleted}/${currentRequired} supervised services & approval by Senior Mentor ${seniorProfile.user.fullName}. ${reviewNoteSummary}`,
            changedById: seniorProfile.user.id,
          },
        });
      }
      await enqueueNotificationOutbox(
        {
          userId: juniorProfile.user.id,
          bookingId: booking.id,
          eventType: 'worker:promoted_senior',
          room: `user:${juniorProfile.user.id}`,
          priority: NotificationPriority.HIGH,
          title: 'Congratulations! You are Now a SENIOR Worker',
          message: `You completed ${currentCompleted}/${currentRequired} supervised services and passed Senior Mentor ${seniorProfile.user.fullName}'s final review! You now count as a Senior Specialist and receive independent jobs.`,
          actionUrl: '/worker/jobs',
          payload: {
            bookingId: booking.id,
            completedCount: currentCompleted,
            requiredCount: currentRequired,
            newLevel: 'SENIOR',
          },
          dedupeKey: `jr_promoted:${juniorProfile.id}:${booking.id}`,
        },
        tx
      );
    } else {
      await tx.workerApprovedSkill.update({
        where: { id: targetSkill.id },
        data: {
          mentorNotes: reviewNoteSummary,
        },
      });
      await enqueueNotificationOutbox(
        {
          userId: juniorProfile.user.id,
          bookingId: booking.id,
          eventType: 'booking:status_updated',
          room: `user:${juniorProfile.user.id}`,
          priority: NotificationPriority.NORMAL,
          title: `Senior Review Recorded (${currentCompleted}/${currentRequired})`,
          message: `${seniorProfile.user.fullName} rated your supervised work ${rating}/5★ on ${booking.service.name} (${booking.bookingCode}). ${currentRequired - currentCompleted} more services needed for Senior promotion.`,
          actionUrl: '/worker/jobs?tab=supervised',
          payload: {
            bookingId: booking.id,
            rating,
            completedCount: currentCompleted,
            requiredCount: currentRequired,
          },
          dedupeKey: `jr_reviewed:${booking.id}`,
        },
        tx
      );
    }
  }

  await tx.booking.update({
    where: { id: booking.id },
    data: { workflowState: nextWf as Prisma.InputJsonValue },
  });

  return { updatedState: nextWf, promotedToSenior, heldExtension, completedCount: currentCompleted, requiredCount: currentRequired };
}

export async function completeBookingExecution(params: {
  workerUserId: string;
  bookingId: string;
  completionNotes?: string;
  workflowState?: Record<string, unknown>;
  juniorReview?: SeniorJuniorReviewInput;
}) {
  const { profile, booking } = await assertAssignedWorkerOwnsBooking(params.workerUserId, params.bookingId);
  if (booking.status !== BookingStatus.IN_PROGRESS) {
    throw new AppError(409, `Booking must be IN_PROGRESS before completing (current: ${booking.status})`, 'INVALID_STATE');
  }

  const now = new Date();
  const completed = await prisma.$transaction(async (tx) => {
    const pendingQuote = await tx.bookingQuotation.findFirst({
      where: { bookingId: booking.id, status: QuotationStatus.PENDING },
    });
    if (pendingQuote) {
      throw new AppError(
        409,
        'Customer has a pending extra-work quotation. Wait for approval or rejection before completing.',
        'PENDING_QUOTATION_UNDECIDED'
      );
    }

    const wfCfg = (booking.service.workflowConfig as { requiresBeforePhoto?: boolean; requiresAfterPhoto?: boolean } | null) || {};
    if (wfCfg.requiresBeforePhoto || wfCfg.requiresAfterPhoto) {
      const proofs = await tx.bookingProof.findMany({ where: { bookingId: booking.id } });
      if (wfCfg.requiresBeforePhoto && !proofs.some((p) => p.stage === 'BEFORE_SERVICE')) {
        throw new AppError(400, 'Before-service photo proof is required by this service workflow before completion.', 'BEFORE_PHOTO_REQUIRED');
      }
      if (wfCfg.requiresAfterPhoto && !proofs.some((p) => p.stage === 'AFTER_SERVICE')) {
        throw new AppError(400, 'After-service photo proof is required by this service workflow before completion.', 'AFTER_PHOTO_REQUIRED');
      }
    }

    const mergedState = {
      ...((booking.workflowState as Record<string, unknown>) || {}),
      ...(params.workflowState || {}),
      completionNotes: params.completionNotes || undefined,
    };

    const nextPaymentStatus =
      booking.depositPaid >= booking.totalAmount
        ? BookingPaymentStatus.PAID
        : booking.paymentStatus === BookingPaymentStatus.DEPOSIT_PAID
          ? BookingPaymentStatus.DEPOSIT_PAID
          : BookingPaymentStatus.UNPAID;

    const updatedBooking = await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: BookingStatus.COMPLETED,
        completedAt: now,
        paymentStatus: nextPaymentStatus,
        workflowState: mergedState as Prisma.InputJsonValue,
      },
    });

    // Release FAST occupancy & increment completed count
    await tx.workerProfile.update({
      where: { id: profile.id },
      data: {
        ...(booking.bookingMode === BookingMode.FAST && profile.activeFastBookingId === booking.id
          ? { isOccupied: false, activeFastBookingId: null }
          : {}),
        completedBookingsCount: { increment: 1 },
      },
    });

    // If a Junior worker participated in supervised work alongside the Senior, credit supervised job & apply compulsory Senior review / 20-job promotion gate!
    if (booking.supervisedJuniorId) {
      await applySupervisedCreditAndGate(tx, {
        booking: {
          ...booking,
          workflowState: mergedState,
        },
        seniorProfile: {
          id: profile.id,
          workerCode: profile.workerCode,
          user: { id: profile.user.id, fullName: profile.user.fullName },
        },
        juniorReview: params.juniorReview,
      });
    }

    await tx.bookingStatusHistory.create({
      data: {
        bookingId: booking.id,
        fromStatus: BookingStatus.IN_PROGRESS,
        toStatus: BookingStatus.COMPLETED,
        actorId: params.workerUserId,
        actorRole: 'WORKER',
        note: params.completionNotes || 'Service completed by worker',
      },
    });

    await enqueueNotificationOutbox(
      {
        userId: booking.customerId,
        bookingId: booking.id,
        eventType: 'booking:status_updated',
        room: `user:${booking.customerId}`,
        priority: NotificationPriority.HIGH,
        title: 'Service Completed — Review Bill & Pay',
        message: `${profile.user.fullName} completed ${booking.service.name} (${booking.bookingCode}). Total: ₹${booking.totalAmount}. Complete demo payment & review.`,
        actionUrl: '/customer/bookings',
        payload: {
          bookingId: booking.id,
          bookingCode: booking.bookingCode,
          status: BookingStatus.COMPLETED,
          totalAmount: booking.totalAmount,
          balanceDue: Math.max(0, booking.totalAmount - booking.depositPaid),
        },
        dedupeKey: `completed:${booking.id}`,
      },
      tx
    );

    const finalBooking = await tx.booking.findUnique({ where: { id: booking.id } });
    return finalBooking || updatedBooking;
  });

  await flushNotificationOutbox();
  if (booking.supervisedJuniorId) {
    invalidateWorkerAccessCache();
  }
  return completed;
}

export async function submitSeniorReviewForJunior(params: {
  seniorUserId: string;
  bookingId: string;
  review: SeniorJuniorReviewInput;
}) {
  const { profile, booking } = await assertAssignedWorkerOwnsBooking(params.seniorUserId, params.bookingId);
  if (booking.status !== BookingStatus.COMPLETED && booking.status !== BookingStatus.CLOSED) {
    throw new AppError(409, 'Submit Junior review after completing the service.', 'INVALID_STATE');
  }
  if (!booking.supervisedJuniorId) {
    throw new AppError(400, 'No Junior companion was paired on this booking.', 'NO_JUNIOR_PAIRED');
  }
  const wf = (booking.workflowState as Record<string, unknown> | null) || {};
  if (wf.juniorReview && wf.juniorReviewPending === false) {
    throw new AppError(409, 'Senior review has already been submitted for this supervised service.', 'ALREADY_REVIEWED');
  }

  const result = await prisma.$transaction(async (tx) => {
    const gateRes = await applySupervisedCreditAndGate(tx, {
      booking,
      seniorProfile: {
        id: profile.id,
        workerCode: profile.workerCode,
        user: { id: profile.user.id, fullName: profile.user.fullName },
      },
      juniorReview: params.review,
    });
    const refreshedBooking = await tx.booking.findUnique({ where: { id: booking.id } });
    return { booking: refreshedBooking, ...gateRes };
  });

  await flushNotificationOutbox();
  if (result.promotedToSenior || result.heldExtension) {
    invalidateWorkerAccessCache();
  }
  return result;
}

export async function pairSupervisedJunior(params: {
  adminId: string;
  bookingId: string;
  juniorWorkerProfileId: string;
}) {
  const booking = await prisma.booking.findUnique({
    where: { id: params.bookingId },
    include: {
      service: true,
      requiredSkill: true,
      customer: { select: { fullName: true } },
      assignedWorker: { include: { user: { select: { fullName: true, phone: true } } } },
    },
  });
  if (!booking) throw new AppError(404, 'Booking not found', 'BOOKING_NOT_FOUND');

  const candidateSkills = await prisma.workerApprovedSkill.findMany({
    where: {
      workerProfileId: params.juniorWorkerProfileId,
      approvalStatus: SkillApprovalStatus.ACTIVE,
      currentLevel: WorkerLevel.JUNIOR,
      skill: { categoryId: booking.categoryId },
    },
    include: {
      workerProfile: { include: { user: { select: { id: true, fullName: true, phone: true } } } },
    },
  });
  const juniorSkill =
    candidateSkills.find((s) => s.skillId === booking.requiredSkillId) || candidateSkills[0] || null;
  if (!juniorSkill) {
    throw new AppError(400, 'Selected worker must hold an ACTIVE JUNIOR approval under this service category', 'INVALID_JUNIOR_SKILL');
  }

  const junior = juniorSkill.workerProfile;
  const existingWf = (booking.workflowState as Record<string, unknown> | null) || {};
  const juniorCompanion = {
    juniorWorkerProfileId: junior.id,
    juniorName: junior.user.fullName,
    juniorPhone: junior.user.phone,
    juniorWorkerCode: junior.workerCode,
    seniorName: booking.assignedWorker?.user?.fullName || 'Assigned Senior',
    seniorPhone: booking.assignedWorker?.user?.phone || null,
    seniorWorkerCode: booking.assignedWorker?.workerCode || '',
    directAddress: booking.address,
    directLandmark: booking.landmark,
    directCity: booking.city,
    customerName: booking.customer?.fullName || null,
    workScope: booking.problemDescription,
    serviceName: booking.service.name,
    requiredSkillName: booking.requiredSkill.name,
    scheduledAt: booking.scheduledStartAt ? booking.scheduledStartAt.toISOString() : null,
    mentorNote: `Admin Paired Junior for ${booking.service.name} at ${booking.address}.`,
    assignedAt: new Date().toISOString(),
    juniorAckStatus: 'NOTIFIED',
    acknowledgedAt: null,
  };

  return prisma.booking.update({
    where: { id: booking.id },
    data: {
      supervisedJuniorId: params.juniorWorkerProfileId,
      workflowState: { ...existingWf, juniorCompanion } as Prisma.InputJsonValue,
    },
  });
}

const ACTIVE_PAIRABLE_STATUSES: BookingStatus[] = [
  BookingStatus.ACCEPTED,
  BookingStatus.CONFIRMED,
  BookingStatus.EN_ROUTE,
  BookingStatus.ARRIVED,
  BookingStatus.OTP_VERIFIED,
  BookingStatus.IN_PROGRESS,
];

function buildJuniorCardFromSkills(params: {
  workerSkills: Array<{
    id: string;
    skillId: string;
    supervisedJobsCompleted: number;
    supervisedJobsRequired: number;
    mentorNotes: string | null;
    skill: { id: string; name: string; categoryId: string; category: { id: string; name: string } };
    workerProfile: {
      id: string;
      workerCode: string;
      dutyStatus: string;
      isOccupied: boolean;
      latitude: number | null;
      longitude: number | null;
      ratingAvg: number;
      completedBookingsCount: number;
      yearsOfExperience: number | null;
      bio: string | null;
      user: { id: string; fullName: string; phone: string; city: string | null; avatarUrl: string | null };
      supervisedBookings: Array<{
        id: string;
        bookingCode: string;
        service: { name: string };
        assignedWorker: { workerCode: string; user: { fullName: string } } | null;
      }>;
    };
  }>;
  booking?: {
    id: string;
    requiredSkillId: string;
    supervisedJuniorId: string | null;
    latitude: number | null;
    longitude: number | null;
  };
  historyStatsMap?: Map<string, { totalHistory: number; pendingReviews: number; lastSupervisedAt: string | null }>;
}) {
  const byWorker = new Map<string, typeof params.workerSkills>();
  for (const row of params.workerSkills) {
    const list = byWorker.get(row.workerProfile.id) || [];
    list.push(row);
    byWorker.set(row.workerProfile.id, list);
  }

  return Array.from(byWorker.values())
    .map((rows) => {
      const wp = rows[0].workerProfile;
      const exactRow = params.booking ? rows.find((r) => r.skillId === params.booking!.requiredSkillId) : null;
      const primaryRow =
        exactRow ||
        [...rows].sort((a, b) => b.supervisedJobsCompleted - a.supervisedJobsCompleted)[0];

      const isOnline = String(wp.dutyStatus || '').toLowerCase() === 'online';
      const isPairedToThis = params.booking ? params.booking.supervisedJuniorId === wp.id : false;
      const activeOther = wp.supervisedBookings.find((sb) => !params.booking || sb.id !== params.booking.id);
      const busyElsewhere = !isPairedToThis && (wp.isOccupied || Boolean(activeOther));
      const isFree = !busyElsewhere;

      const distanceKm =
        params.booking &&
          wp.latitude != null &&
          wp.longitude != null &&
          params.booking.latitude != null &&
          params.booking.longitude != null
          ? haversineDistanceKm(wp.latitude, wp.longitude, params.booking.latitude, params.booking.longitude)
          : null;

      let availabilityState: 'ONLINE_FREE' | 'ONLINE_BUSY' | 'OFFLINE' = 'OFFLINE';
      if (isOnline && isFree) availabilityState = 'ONLINE_FREE';
      else if (isOnline) availabilityState = 'ONLINE_BUSY';

      const requiredCount = Math.max(
        MIN_SUPERVISED_SERVICES_FOR_SENIOR,
        primaryRow.supervisedJobsRequired || MIN_SUPERVISED_SERVICES_FOR_SENIOR
      );
      const stats = params.historyStatsMap?.get(wp.id);

      return {
        workerProfileId: wp.id,
        userId: wp.user.id,
        workerCode: wp.workerCode,
        fullName: wp.user.fullName,
        phone: wp.user.phone,
        city: wp.user.city,
        avatarUrl: wp.user.avatarUrl,
        bio: wp.bio,
        yearsOfExperience: wp.yearsOfExperience ?? 0,
        completedBookingsCount: wp.completedBookingsCount ?? 0,
        dutyStatus: wp.dutyStatus,
        isOnline,
        isFree,
        isPairedToThis,
        availabilityState,
        matchType: exactRow ? ('EXACT_SKILL' as const) : ('RELATED_CATEGORY' as const),
        primarySkillName: primaryRow.skill.name,
        primaryCategoryName: primaryRow.skill.category.name,
        allSkills: rows.map((r) => ({
          skillId: r.skillId,
          skillName: r.skill.name,
          categoryName: r.skill.category.name,
          supervisedJobsCompleted: r.supervisedJobsCompleted,
          supervisedJobsRequired: Math.max(
            MIN_SUPERVISED_SERVICES_FOR_SENIOR,
            r.supervisedJobsRequired || MIN_SUPERVISED_SERVICES_FOR_SENIOR
          ),
        })),
        busyWithSeniorName: activeOther?.assignedWorker?.user?.fullName || null,
        busyBookingCode: activeOther?.bookingCode || null,
        busyServiceName: activeOther?.service?.name || null,
        distanceKm,
        supervisedJobsCompleted: primaryRow.supervisedJobsCompleted,
        supervisedJobsRequired: requiredCount,
        readyForPromotion: primaryRow.supervisedJobsCompleted >= requiredCount,
        mentorNotes: primaryRow.mentorNotes,
        ratingAvg: wp.ratingAvg,
        totalSupervisedHistoryCount: stats?.totalHistory ?? 0,
        pendingReviewCount: stats?.pendingReviews ?? 0,
        lastSupervisedAt: stats?.lastSupervisedAt ?? null,
      };
    })
    .sort((a, b) => {
      if (a.isPairedToThis !== b.isPairedToThis) return a.isPairedToThis ? -1 : 1;
      const rank = { ONLINE_FREE: 0, ONLINE_BUSY: 1, OFFLINE: 2 };
      if (rank[a.availabilityState] !== rank[b.availabilityState]) {
        return rank[a.availabilityState] - rank[b.availabilityState];
      }
      if (a.matchType !== b.matchType) return a.matchType === 'EXACT_SKILL' ? -1 : 1;
      if (a.distanceKm != null && b.distanceKm != null) return a.distanceKm - b.distanceKm;
      return a.fullName.localeCompare(b.fullName);
    });
}

export async function listAvailableJuniorsForBooking(seniorUserId: string, bookingId: string) {
  const seniorProfile = await prisma.workerProfile.findUnique({
    where: { userId: seniorUserId },
    include: { user: { select: { id: true, fullName: true } } },
  });
  if (!seniorProfile) {
    throw new AppError(404, 'Senior worker profile not found', 'PROFILE_NOT_FOUND');
  }

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      service: true,
      requiredSkill: true,
      category: true,
      workerRequests: {
        where: { workerProfileId: seniorProfile.id },
        take: 1,
      },
    },
  });
  if (!booking) throw new AppError(404, 'Booking not found', 'BOOKING_NOT_FOUND');

  const hasRequestOrAssignment =
    booking.assignedWorkerId === seniorProfile.id || booking.workerRequests.length > 0;
  if (!hasRequestOrAssignment) {
    throw new AppError(403, 'You are not assigned or invited to this booking.', 'FORBIDDEN');
  }

  const juniorSkills = await prisma.workerApprovedSkill.findMany({
    where: {
      skill: { categoryId: booking.categoryId },
      approvalStatus: SkillApprovalStatus.ACTIVE,
      currentLevel: WorkerLevel.JUNIOR,
      workerProfileId: { not: seniorProfile.id },
      workerProfile: {
        isApprovedWorker: true,
      },
    },
    include: {
      skill: { include: { category: true } },
      workerProfile: {
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              phone: true,
              city: true,
              avatarUrl: true,
            },
          },
          supervisedBookings: {
            where: {
              id: { not: booking.id },
              status: { in: ACTIVE_PAIRABLE_STATUSES },
            },
            select: {
              id: true,
              bookingCode: true,
              service: { select: { name: true } },
              assignedWorker: { select: { workerCode: true, user: { select: { fullName: true } } } },
            },
          },
        },
      },
    },
  });

  const juniors = buildJuniorCardFromSkills({
    workerSkills: juniorSkills,
    booking: {
      id: booking.id,
      requiredSkillId: booking.requiredSkillId,
      supervisedJuniorId: booking.supervisedJuniorId,
      latitude: booking.latitude,
      longitude: booking.longitude,
    },
  });

  return {
    bookingId: booking.id,
    bookingCode: booking.bookingCode,
    serviceName: booking.service.name,
    skillName: booking.requiredSkill.name,
    categoryName: booking.category.name,
    pairedJuniorId: booking.supervisedJuniorId,
    juniors,
  };
}

export async function listSeniorCategoryJuniors(seniorUserId: string) {
  const seniorProfile = await prisma.workerProfile.findUnique({
    where: { userId: seniorUserId },
    include: {
      user: { select: { id: true, fullName: true } },
      approvedSkills: {
        where: {
          approvalStatus: SkillApprovalStatus.ACTIVE,
          currentLevel: WorkerLevel.SENIOR,
        },
        include: {
          skill: { include: { category: true } },
        },
      },
    },
  });
  if (!seniorProfile) {
    throw new AppError(404, 'Senior worker profile not found', 'PROFILE_NOT_FOUND');
  }

  const categoryMap = new Map<string, string>();
  for (const s of seniorProfile.approvedSkills) {
    categoryMap.set(s.skill.categoryId, s.skill.category.name);
  }
  const categoryIds = Array.from(categoryMap.keys());
  if (categoryIds.length === 0) {
    return { categories: [], juniors: [], totalJuniors: 0 };
  }

  const juniorSkills = await prisma.workerApprovedSkill.findMany({
    where: {
      skill: { categoryId: { in: categoryIds } },
      approvalStatus: SkillApprovalStatus.ACTIVE,
      currentLevel: WorkerLevel.JUNIOR,
      workerProfileId: { not: seniorProfile.id },
      workerProfile: { isApprovedWorker: true },
    },
    include: {
      skill: { include: { category: true } },
      workerProfile: {
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              phone: true,
              city: true,
              avatarUrl: true,
            },
          },
          supervisedBookings: {
            where: {
              status: { in: ACTIVE_PAIRABLE_STATUSES },
            },
            select: {
              id: true,
              bookingCode: true,
              service: { select: { name: true } },
              assignedWorker: { select: { workerCode: true, user: { select: { fullName: true } } } },
            },
          },
        },
      },
    },
  });

  const juniorProfileIds = Array.from(new Set(juniorSkills.map((js) => js.workerProfileId)));
  const historyRows = juniorProfileIds.length
    ? await prisma.booking.findMany({
      where: { supervisedJuniorId: { in: juniorProfileIds } },
      select: {
        supervisedJuniorId: true,
        status: true,
        workflowState: true,
        completedAt: true,
        scheduledStartAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    })
    : [];

  const historyStatsMap = new Map<string, { totalHistory: number; pendingReviews: number; lastSupervisedAt: string | null }>();
  for (const row of historyRows) {
    if (!row.supervisedJuniorId) continue;
    const prev = historyStatsMap.get(row.supervisedJuniorId) || {
      totalHistory: 0,
      pendingReviews: 0,
      lastSupervisedAt: null,
    };
    const wf = (row.workflowState as Record<string, unknown> | null) || {};
    const isCompleted = row.status === BookingStatus.COMPLETED || row.status === BookingStatus.CLOSED;
    const needsReview = isCompleted && (!wf.juniorReview || Boolean(wf.juniorReviewPending));
    const ts = (row.completedAt || row.scheduledStartAt || row.createdAt).toISOString();
    historyStatsMap.set(row.supervisedJuniorId, {
      totalHistory: prev.totalHistory + 1,
      pendingReviews: prev.pendingReviews + (needsReview ? 1 : 0),
      lastSupervisedAt: prev.lastSupervisedAt || ts,
    });
  }

  const juniors = buildJuniorCardFromSkills({
    workerSkills: juniorSkills,
    historyStatsMap,
  });

  return {
    categories: Array.from(categoryMap.entries()).map(([id, name]) => ({ id, name })),
    totalJuniors: juniors.length,
    juniors,
  };
}

export async function getJuniorWorkerDetailAndHistory(seniorUserId: string, juniorWorkerProfileId: string) {
  const seniorProfile = await prisma.workerProfile.findUnique({
    where: { userId: seniorUserId },
    include: {
      approvedSkills: {
        where: { approvalStatus: SkillApprovalStatus.ACTIVE },
        include: { skill: { include: { category: true } } },
      },
    },
  });
  if (!seniorProfile) {
    throw new AppError(404, 'Worker profile not found', 'PROFILE_NOT_FOUND');
  }

  const juniorProfile = await prisma.workerProfile.findUnique({
    where: { id: juniorWorkerProfileId },
    include: {
      user: { select: { id: true, fullName: true, phone: true, city: true, avatarUrl: true } },
      approvedSkills: {
        where: { approvalStatus: SkillApprovalStatus.ACTIVE },
        include: { skill: { include: { category: true } } },
        orderBy: { createdAt: 'asc' },
      },
      supervisedBookings: {
        where: { status: { in: ACTIVE_PAIRABLE_STATUSES } },
        select: {
          id: true,
          bookingCode: true,
          service: { select: { name: true } },
          assignedWorker: { select: { workerCode: true, user: { select: { fullName: true } } } },
        },
      },
      levelHistory: {
        include: {
          skill: { select: { name: true } },
          changedBy: { select: { fullName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
      },
    },
  });
  if (!juniorProfile) {
    throw new AppError(404, 'Junior worker not found', 'JUNIOR_NOT_FOUND');
  }

  const seniorCatIds = new Set(
    seniorProfile.approvedSkills
      .filter((s) => s.currentLevel === WorkerLevel.SENIOR)
      .map((s) => s.skill.categoryId)
  );
  const juniorCatIds = new Set(juniorProfile.approvedSkills.map((s) => s.skill.categoryId));
  const sharesCategory = Array.from(juniorCatIds).some((cid) => seniorCatIds.has(cid));
  if (seniorProfile.id !== juniorProfile.id && !sharesCategory) {
    throw new AppError(403, 'You can only inspect Juniors under your approved service categories.', 'FORBIDDEN');
  }

  const supervisedHistoryRaw = await prisma.booking.findMany({
    where: { supervisedJuniorId: juniorProfile.id },
    include: {
      service: { select: { id: true, name: true } },
      category: { select: { id: true, name: true } },
      requiredSkill: { select: { id: true, name: true } },
      assignedWorker: {
        include: {
          user: { select: { id: true, fullName: true, phone: true } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  const primarySkill =
    juniorProfile.approvedSkills.find((s) => s.currentLevel === WorkerLevel.JUNIOR && seniorCatIds.has(s.skill.categoryId)) ||
    juniorProfile.approvedSkills.find((s) => s.currentLevel === WorkerLevel.JUNIOR) ||
    juniorProfile.approvedSkills[0] ||
    null;

  const isOnline = String(juniorProfile.dutyStatus || '').toLowerCase() === 'online';
  const activeAssignment = juniorProfile.supervisedBookings[0] || null;
  const isBusy = juniorProfile.isOccupied || Boolean(activeAssignment);

  const history = supervisedHistoryRaw.map((b) => {
    const wf = (b.workflowState as Record<string, unknown> | null) || {};
    const companion = (wf.juniorCompanion as Record<string, unknown> | undefined) || {};
    const eventTs = new Date(b.completedAt || b.scheduledStartAt || b.createdAt);
    const dayOfWeek = eventTs.toLocaleDateString('en-IN', { weekday: 'long' });
    const dateLabel = eventTs.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const timeLabel = eventTs.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
    const isCompleted = b.status === BookingStatus.COMPLETED || b.status === BookingStatus.CLOSED;

    return {
      bookingId: b.id,
      bookingCode: b.bookingCode,
      serviceName: b.service.name,
      categoryName: b.category.name,
      skillName: b.requiredSkill.name,
      status: b.status,
      bookingMode: b.bookingMode,
      eventTimestamp: eventTs.toISOString(),
      dayOfWeek,
      dateLabel,
      timeLabel,
      address: b.address,
      city: b.city,
      problemDescription: b.problemDescription,
      seniorMentor: {
        name: b.assignedWorker?.user?.fullName || (companion.seniorName as string) || 'Senior Mentor',
        workerCode: b.assignedWorker?.workerCode || (companion.seniorWorkerCode as string) || '',
        phone: b.assignedWorker?.user?.phone || (companion.seniorPhone as string) || null,
      },
      mentorNote: (companion.mentorNote as string) || null,
      juniorAckStatus: (companion.juniorAckStatus as string) || null,
      juniorReview: (wf.juniorReview as Record<string, unknown> | undefined) || null,
      juniorReviewPending: Boolean(isCompleted && !wf.juniorReview),
    };
  });

  const requiredCount = Math.max(
    MIN_SUPERVISED_SERVICES_FOR_SENIOR,
    primarySkill?.supervisedJobsRequired || MIN_SUPERVISED_SERVICES_FOR_SENIOR
  );
  const completedCount = primarySkill?.supervisedJobsCompleted ?? 0;

  return {
    junior: {
      workerProfileId: juniorProfile.id,
      userId: juniorProfile.user.id,
      workerCode: juniorProfile.workerCode,
      fullName: juniorProfile.user.fullName,
      phone: juniorProfile.user.phone,
      city: juniorProfile.user.city,
      avatarUrl: juniorProfile.user.avatarUrl,
      bio: juniorProfile.bio,
      yearsOfExperience: juniorProfile.yearsOfExperience ?? 0,
      ratingAvg: juniorProfile.ratingAvg,
      completedBookingsCount: juniorProfile.completedBookingsCount ?? 0,
      dutyStatus: juniorProfile.dutyStatus,
      isOnline,
      isFree: !isBusy,
      availabilityState: isOnline && !isBusy ? 'ONLINE_FREE' : isOnline ? 'ONLINE_BUSY' : 'OFFLINE',
      busyWithSeniorName: activeAssignment?.assignedWorker?.user?.fullName || null,
      busyBookingCode: activeAssignment?.bookingCode || null,
      busyServiceName: activeAssignment?.service?.name || null,
      supervisedJobsCompleted: completedCount,
      supervisedJobsRequired: requiredCount,
      currentLevel: primarySkill?.currentLevel || WorkerLevel.JUNIOR,
      mentorNotes: primarySkill?.mentorNotes || null,
      allSkills: juniorProfile.approvedSkills.map((s) => ({
        skillId: s.skillId,
        skillName: s.skill.name,
        categoryName: s.skill.category.name,
        currentLevel: s.currentLevel,
        supervisedJobsCompleted: s.supervisedJobsCompleted,
        supervisedJobsRequired: Math.max(MIN_SUPERVISED_SERVICES_FOR_SENIOR, s.supervisedJobsRequired || MIN_SUPERVISED_SERVICES_FOR_SENIOR),
      })),
    },
    history,
    levelHistories: juniorProfile.levelHistory.map((h) => ({
      id: h.id,
      skillName: h.skill.name,
      previousLevel: h.previousLevel,
      newLevel: h.newLevel,
      reason: h.reason,
      changedByName: h.changedBy.fullName,
      createdAt: h.createdAt,
    })),
  };
}

export async function seniorPairJuniorToBooking(params: {
  seniorUserId: string;
  bookingId: string;
  juniorWorkerProfileId: string;
  mentorNote?: string;
}) {
  const seniorProfile = await prisma.workerProfile.findUnique({
    where: { userId: params.seniorUserId },
    include: { user: { select: { id: true, fullName: true, phone: true } } },
  });
  if (!seniorProfile) throw new AppError(404, 'Senior profile not found', 'PROFILE_NOT_FOUND');

  const booking = await prisma.booking.findUnique({
    where: { id: params.bookingId },
    include: {
      service: true,
      requiredSkill: true,
      category: true,
      customer: { select: { id: true, fullName: true, phone: true } },
    },
  });
  if (!booking) throw new AppError(404, 'Booking not found', 'BOOKING_NOT_FOUND');
  if (booking.assignedWorkerId !== seniorProfile.id) {
    throw new AppError(403, 'Accept this booking first before assigning a Junior companion.', 'FORBIDDEN');
  }
  if (!ACTIVE_PAIRABLE_STATUSES.includes(booking.status)) {
    throw new AppError(409, 'Booking is not in an active stage for companion pairing.', 'INVALID_STATE');
  }
  if (params.juniorWorkerProfileId === seniorProfile.id) {
    throw new AppError(400, 'Senior cannot select themselves as Junior companion.', 'INVALID_JUNIOR');
  }

  const candidateSkills = await prisma.workerApprovedSkill.findMany({
    where: {
      workerProfileId: params.juniorWorkerProfileId,
      approvalStatus: SkillApprovalStatus.ACTIVE,
      currentLevel: WorkerLevel.JUNIOR,
      skill: { categoryId: booking.categoryId },
    },
    include: {
      skill: true,
      workerProfile: {
        include: {
          user: { select: { id: true, fullName: true, phone: true, city: true } },
          supervisedBookings: {
            where: {
              id: { not: booking.id },
              status: { in: ACTIVE_PAIRABLE_STATUSES },
            },
            select: { id: true },
          },
        },
      },
    },
  });

  const juniorSkill =
    candidateSkills.find((s) => s.skillId === booking.requiredSkillId) || candidateSkills[0] || null;

  if (!juniorSkill || !juniorSkill.workerProfile.isApprovedWorker) {
    throw new AppError(400, 'Selected worker must hold an ACTIVE JUNIOR approval under this service category.', 'INVALID_JUNIOR_SKILL');
  }

  const junior = juniorSkill.workerProfile;
  if (String(junior.dutyStatus || '').toLowerCase() !== 'online') {
    throw new AppError(409, `${junior.user.fullName} is currently Off Duty. Select an On-Duty Junior worker.`, 'JUNIOR_OFFLINE');
  }
  if (booking.supervisedJuniorId !== junior.id && (junior.isOccupied || junior.supervisedBookings.length > 0)) {
    throw new AppError(409, `${junior.user.fullName} is currently busy with another Senior worker.`, 'JUNIOR_BUSY');
  }

  const customerContactName =
    (typeof (booking.addressComponents as any)?.contactName === 'string' &&
      (booking.addressComponents as any).contactName.trim()) ||
    booking.customer.fullName;
  const directAddress = booking.address;
  const siteSummary = directAddress || maskCustomerArea(booking.city, booking.address, booking.landmark);
  const mentorNote =
    params.mentorNote?.trim() ||
    `Direct Job Dispatch by ${seniorProfile.user.fullName} (${seniorProfile.user.phone}) for ${booking.service.name} (${booking.requiredSkill.name}). Address: ${directAddress}${booking.landmark ? ` (Near ${booking.landmark})` : ''}. Work Scope: ${booking.problemDescription}.`;

  const existingWf = (booking.workflowState as Record<string, unknown> | null) || {};
  const juniorCompanion = {
    juniorWorkerProfileId: junior.id,
    juniorName: junior.user.fullName,
    juniorPhone: junior.user.phone,
    juniorWorkerCode: junior.workerCode,
    seniorName: seniorProfile.user.fullName,
    seniorPhone: seniorProfile.user.phone,
    seniorWorkerCode: seniorProfile.workerCode,
    directAddress,
    directLandmark: booking.landmark,
    directCity: booking.city,
    directPincode: (booking.addressComponents as any)?.pincode || null,
    customerName: customerContactName,
    workScope: booking.problemDescription,
    serviceName: booking.service.name,
    requiredSkillName: booking.requiredSkill.name,
    scheduledAt: booking.scheduledStartAt ? booking.scheduledStartAt.toISOString() : null,
    mentorNote,
    assignedAt: new Date().toISOString(),
    juniorAckStatus: 'NOTIFIED',
    acknowledgedAt: null,
  };

  const updated = await prisma.$transaction(async (tx) => {
    const b = await tx.booking.update({
      where: { id: booking.id },
      data: {
        supervisedJuniorId: junior.id,
        workflowState: {
          ...existingWf,
          juniorCompanion,
        } as Prisma.InputJsonValue,
      },
      include: {
        service: true,
        category: true,
        requiredSkill: true,
        supervisedJunior: {
          include: {
            user: { select: { id: true, fullName: true, phone: true, city: true } },
          },
        },
      },
    });

    await tx.bookingStatusHistory.create({
      data: {
        bookingId: booking.id,
        fromStatus: booking.status,
        toStatus: booking.status,
        actorId: params.seniorUserId,
        actorRole: 'WORKER',
        note: `Senior paired Junior companion ${junior.user.fullName} (${junior.workerCode})`,
      },
    });

    await enqueueNotificationOutbox(
      {
        userId: junior.user.id,
        bookingId: booking.id,
        eventType: 'booking:junior_assigned',
        room: `user:${junior.user.id}`,
        priority: NotificationPriority.HIGH,
        title: `New Supervised Field Job from ${seniorProfile.user.fullName}`,
        message: `${booking.service.name} (${booking.bookingCode}) · Location: ${siteSummary} · Senior Mentor: ${seniorProfile.user.fullName} (${seniorProfile.user.phone}) · Note: ${mentorNote}`,
        actionUrl: '/worker/jobs?tab=supervised',
        payload: {
          bookingId: booking.id,
          bookingCode: booking.bookingCode,
          serviceName: booking.service.name,
          categoryName: booking.category.name,
          siteSummary,
          scheduledStartAt: booking.scheduledStartAt,
          seniorName: seniorProfile.user.fullName,
          seniorPhone: seniorProfile.user.phone,
          mentorNote,
        },
        dedupeKey: `junior_pair:${booking.id}:${junior.id}:${Date.now()}`,
      },
      tx
    );

    await enqueueNotificationOutbox(
      {
        userId: booking.customerId,
        bookingId: booking.id,
        eventType: 'booking:status_updated',
        room: `user:${booking.customerId}`,
        priority: NotificationPriority.NORMAL,
        title: 'Certified Junior Companion Added',
        message: `${seniorProfile.user.fullName} is accompanying certified Junior specialist ${junior.user.fullName} (${junior.workerCode}) for supervised assistance on ${booking.bookingCode}.`,
        actionUrl: '/customer/bookings',
        payload: {
          bookingId: booking.id,
          bookingCode: booking.bookingCode,
          supervisedJuniorName: junior.user.fullName,
        },
        dedupeKey: `cust_junior_info:${booking.id}:${junior.id}`,
      },
      tx
    );

    return b;
  });

  await flushNotificationOutbox();
  return updated;
}

export async function seniorRemoveJuniorFromBooking(seniorUserId: string, bookingId: string) {
  const seniorProfile = await prisma.workerProfile.findUnique({ where: { userId: seniorUserId } });
  if (!seniorProfile) throw new AppError(404, 'Senior profile not found', 'PROFILE_NOT_FOUND');

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { service: true, supervisedJunior: { include: { user: { select: { id: true, fullName: true } } } } },
  });
  if (!booking) throw new AppError(404, 'Booking not found', 'BOOKING_NOT_FOUND');
  if (booking.assignedWorkerId !== seniorProfile.id) {
    throw new AppError(403, 'Forbidden', 'FORBIDDEN');
  }

  const existingWf = (booking.workflowState as Record<string, unknown> | null) || {};
  const { juniorCompanion: _removed, ...restWf } = existingWf;

  const updated = await prisma.booking.update({
    where: { id: booking.id },
    data: {
      supervisedJuniorId: null,
      workflowState: restWf as Prisma.InputJsonValue,
    },
  });

  if (booking.supervisedJunior) {
    await enqueueNotificationOutbox({
      userId: booking.supervisedJunior.user.id,
      bookingId: booking.id,
      eventType: 'booking:junior_assigned',
      room: `user:${booking.supervisedJunior.user.id}`,
      priority: NotificationPriority.NORMAL,
      title: `Supervised Assignment Updated (${booking.bookingCode})`,
      message: `Senior worker updated companion assignment for ${booking.service.name}.`,
      actionUrl: '/worker/jobs?tab=supervised',
      payload: { bookingId: booking.id, removed: true },
      dedupeKey: `junior_unpair:${booking.id}:${Date.now()}`,
    });
    await flushNotificationOutbox();
  }

  return updated;
}

export async function acknowledgeSupervisedBooking(params: {
  juniorUserId: string;
  bookingId: string;
  ackStatus: 'ACKNOWLEDGED' | 'WITH_SENIOR';
}) {
  const juniorProfile = await prisma.workerProfile.findUnique({
    where: { userId: params.juniorUserId },
    include: { user: { select: { id: true, fullName: true, phone: true } } },
  });
  if (!juniorProfile) throw new AppError(404, 'Junior profile not found', 'PROFILE_NOT_FOUND');

  const booking = await prisma.booking.findUnique({
    where: { id: params.bookingId },
    include: {
      service: true,
      assignedWorker: { include: { user: { select: { id: true, fullName: true } } } },
    },
  });
  if (!booking) throw new AppError(404, 'Booking not found', 'BOOKING_NOT_FOUND');
  if (booking.supervisedJuniorId !== juniorProfile.id) {
    throw new AppError(403, 'You are not assigned as Junior companion on this booking.', 'FORBIDDEN');
  }

  const existingWf = (booking.workflowState as Record<string, unknown> | null) || {};
  const existingCompanion = (existingWf.juniorCompanion as Record<string, unknown> | undefined) || {};
  const updatedCompanion = {
    ...existingCompanion,
    juniorWorkerProfileId: juniorProfile.id,
    juniorName: juniorProfile.user.fullName,
    juniorPhone: juniorProfile.user.phone,
    juniorWorkerCode: juniorProfile.workerCode,
    juniorAckStatus: params.ackStatus,
    acknowledgedAt: new Date().toISOString(),
  };

  const updated = await prisma.booking.update({
    where: { id: booking.id },
    data: {
      workflowState: {
        ...existingWf,
        juniorCompanion: updatedCompanion,
      } as Prisma.InputJsonValue,
    },
  });

  if (booking.assignedWorker) {
    const label =
      params.ackStatus === 'WITH_SENIOR'
        ? `${juniorProfile.user.fullName} marked Joined Senior on Site`
        : `${juniorProfile.user.fullName} confirmed Ready to Accompany`;
    await enqueueNotificationOutbox({
      userId: booking.assignedWorker.user.id,
      bookingId: booking.id,
      eventType: 'booking:junior_acknowledged',
      room: `user:${booking.assignedWorker.user.id}`,
      priority: NotificationPriority.HIGH,
      title: `Junior Update · ${booking.bookingCode}`,
      message: `${label} for ${booking.service.name}.`,
      actionUrl: '/worker/jobs',
      payload: {
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        ackStatus: params.ackStatus,
        juniorName: juniorProfile.user.fullName,
      },
      dedupeKey: `junior_ack:${booking.id}:${params.ackStatus}:${Date.now()}`,
    });
    await flushNotificationOutbox();
  }

  return updated;
}

export async function submitBookingReview(params: {
  customerId: string;
  bookingId: string;
  rating: number;
  comment?: string;
  tipAmount?: number;
}) {
  const booking = await prisma.booking.findUnique({
    where: { id: params.bookingId },
    include: { assignedWorker: true },
  });
  if (!booking) throw new AppError(404, 'Booking not found', 'BOOKING_NOT_FOUND');
  if (booking.customerId !== params.customerId) throw new AppError(403, 'Forbidden', 'FORBIDDEN');
  if (!([BookingStatus.COMPLETED, BookingStatus.CLOSED] as BookingStatus[]).includes(booking.status)) {
    throw new AppError(409, 'You can only review completed bookings', 'INVALID_STATE');
  }
  if (!booking.assignedWorkerId) {
    throw new AppError(400, 'No worker assigned to review', 'NO_WORKER');
  }

  const cleanTip = Math.max(0, Math.round(params.tipAmount ?? 0));

  return prisma.$transaction(async (tx) => {
    const existing = await tx.bookingReview.findUnique({ where: { bookingId: booking.id } });
    if (existing) {
      throw new AppError(409, 'Booking already reviewed', 'ALREADY_REVIEWED');
    }

    if (cleanTip > 0) {
      const baseWallet = await getOrCreateCustomerWallet(params.customerId, tx);
      await tx.$queryRaw`SELECT "id" FROM "customer_wallets" WHERE "id" = ${baseWallet.id} FOR UPDATE`;
      const wallet = await tx.customerWallet.findUniqueOrThrow({ where: { id: baseWallet.id } });

      if (wallet.balance >= cleanTip) {
        const nextBal = wallet.balance - cleanTip;
        await tx.customerWallet.update({ where: { id: wallet.id }, data: { balance: nextBal } });
        await tx.walletTransaction.create({
          data: {
            walletId: wallet.id,
            bookingId: booking.id,
            type: WalletTransactionType.TIP,
            amount: -cleanTip,
            balanceAfter: nextBal,
            description: `Tip ₹${cleanTip} for ${booking.bookingCode}`,
            method: 'WALLET',
          },
        });
      }

      await tx.demoPayment.create({
        data: {
          bookingId: booking.id,
          customerId: params.customerId,
          purpose: DemoPaymentPurpose.TIP,
          method: wallet.balance >= cleanTip ? DemoPaymentMethod.WALLET_DEMO : DemoPaymentMethod.ONLINE_DEMO,
          amount: cleanTip,
          status: DemoPaymentStatus.SUCCEEDED,
          isDemo: true,
          referenceCode: `DEMO-TIP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          metadata: { note: '100% pass-through tip credited to worker' },
        },
      });

      await tx.booking.update({
        where: { id: booking.id },
        data: { tipAmount: booking.tipAmount + cleanTip },
      });

      const ledger = await tx.workerEarningLedger.findUnique({ where: { bookingId: booking.id } });
      if (ledger) {
        await tx.workerEarningLedger.update({
          where: { id: ledger.id },
          data: {
            passThroughAmount: ledger.passThroughAmount + cleanTip,
            workerNetAmount: ledger.workerNetAmount + cleanTip,
          },
        });
      }
    }

    const review = await tx.bookingReview.create({
      data: {
        bookingId: booking.id,
        customerId: params.customerId,
        workerProfileId: booking.assignedWorkerId!,
        rating: params.rating,
        comment: params.comment,
        tipAmount: cleanTip,
      },
    });

    const stats = await tx.bookingReview.aggregate({
      where: { workerProfileId: booking.assignedWorkerId!, isVisible: true },
      _avg: { rating: true },
      _count: { rating: true },
    });

    await tx.workerProfile.update({
      where: { id: booking.assignedWorkerId! },
      data: {
        ratingAvg: Number((stats._avg.rating ?? params.rating).toFixed(2)),
        ratingCount: stats._count.rating,
      },
    });

    return review;
  });
}

export async function submitWorkerCustomerRating(params: {
  workerUserId: string;
  bookingId: string;
  rating: number;
  note?: string;
}) {
  const { booking } = await assertAssignedWorkerOwnsBooking(params.workerUserId, params.bookingId);
  if (!([BookingStatus.COMPLETED, BookingStatus.CLOSED] as BookingStatus[]).includes(booking.status)) {
    throw new AppError(409, 'You can only rate completed bookings', 'INVALID_STATE');
  }

  const existing = await prisma.bookingReview.findUnique({ where: { bookingId: booking.id } });
  if (existing) {
    return prisma.bookingReview.update({
      where: { id: existing.id },
      data: {
        workerToCustomerRating: params.rating,
        workerToCustomerNote: params.note,
        workerRatedAt: new Date(),
      },
    });
  }

  return prisma.bookingReview.create({
    data: {
      bookingId: booking.id,
      customerId: booking.customerId,
      workerProfileId: booking.assignedWorkerId!,
      rating: 5,
      isVisible: false,
      workerToCustomerRating: params.rating,
      workerToCustomerNote: params.note,
      workerRatedAt: new Date(),
    },
  });
}

export async function getBookingInvoiceData(params: {
  bookingId: string;
  requesterId: string;
  requesterRole: UserRole;
}) {
  const booking = await prisma.booking.findUnique({
    where: { id: params.bookingId },
    include: {
      service: true,
      category: true,
      customer: { select: { id: true, fullName: true, email: true, phone: true } },
      assignedWorker: {
        include: { user: { select: { id: true, fullName: true } } },
      },
      quotations: { where: { status: QuotationStatus.APPROVED }, orderBy: { version: 'asc' } },
      payments: { orderBy: { createdAt: 'desc' } },
      review: true,
    },
  });

  if (!booking) throw new AppError(404, 'Booking not found', 'BOOKING_NOT_FOUND');
  const allowed =
    params.requesterRole === UserRole.ADMIN ||
    booking.customerId === params.requesterId ||
    booking.assignedWorker?.userId === params.requesterId;
  if (!allowed) throw new AppError(403, 'Forbidden', 'FORBIDDEN');

  const taxableSubtotal =
    booking.subStatus && VISITING_FEE_CANCEL_SUBSTATUSES.includes(booking.subStatus as (typeof VISITING_FEE_CANCEL_SUBSTATUSES)[number])
      ? booking.visitingFeeAmount || PLATFORM_VISITING_FEE
      : Math.max(0, booking.totalAmount - booking.platformFee);
  const gstAmount = Math.round(booking.platformFee * 0.18);

  return {
    invoiceNumber: `INV-${booking.bookingCode}`,
    issuedAt: (booking.completedAt || booking.closedAt || booking.updatedAt).toISOString(),
    bookingId: booking.id,
    bookingCode: booking.bookingCode,
    status: booking.status,
    subStatus: booking.subStatus,
    paymentStatus: booking.paymentStatus,
    preferredPaymentMode: booking.preferredPaymentMode,
    serviceName: booking.service.name,
    categoryName: booking.category.name,
    serviceTier: booking.serviceTier,
    address: booking.address,
    city: booking.city,
    customer: {
      fullName: booking.customer.fullName,
      email: booking.customer.email,
    },
    worker: booking.assignedWorker
      ? {
        workerCode: booking.assignedWorker.workerCode,
        fullName: booking.assignedWorker.user.fullName,
      }
      : null,
    lineItems: {
      baseAmount: booking.baseAmount,
      requirementsDelta: booking.requirementsDelta,
      extraWorkAmount: booking.extraWorkAmount,
      discountAmount: booking.discountAmount,
      platformFee: booking.platformFee,
      visitingFeeAmount: booking.visitingFeeAmount,
      tipAmount: booking.tipAmount,
      taxableSubtotal,
      gstIncludedInFee: gstAmount,
      grandTotal: booking.totalAmount + booking.tipAmount,
    },
    approvedQuotations: booking.quotations,
    payments: booking.payments,
  };
}

export async function getJuniorSelfMentorshipOverview(workerUserId: string) {
  const profile = await prisma.workerProfile.findUnique({
    where: { userId: workerUserId },
    include: {
      user: { select: { id: true, fullName: true, phone: true, city: true } },
      approvedSkills: {
        where: { approvalStatus: SkillApprovalStatus.ACTIVE },
        include: { skill: { include: { category: true } } },
        orderBy: { createdAt: 'asc' },
      },
      levelHistory: {
        include: {
          skill: { select: { name: true } },
          changedBy: { select: { fullName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
      },
    },
  });

  if (!profile) return null;

  const juniorSkills = profile.approvedSkills.filter((s) => s.currentLevel === WorkerLevel.JUNIOR);
  const seniorSkills = profile.approvedSkills.filter((s) => s.currentLevel === WorkerLevel.SENIOR);
  const hasAnyJuniorHistory = juniorSkills.length > 0 || profile.levelHistory.some((h) => h.previousLevel === WorkerLevel.JUNIOR);

  if (!hasAnyJuniorHistory) {
    const supervisedCheck = await prisma.booking.count({ where: { supervisedJuniorId: profile.id } });
    if (supervisedCheck === 0) return null;
  }

  const targetSkills = juniorSkills.length > 0 ? juniorSkills : profile.approvedSkills;
  const primarySkill =
    [...targetSkills].sort((a, b) => b.supervisedJobsCompleted - a.supervisedJobsCompleted)[0] || null;
  const categoryIds = Array.from(new Set(profile.approvedSkills.map((s) => s.skill.categoryId)));

  const [mentorSkillRows, supervisedBookings] = await Promise.all([
    categoryIds.length
      ? prisma.workerApprovedSkill.findMany({
          where: {
            skill: { categoryId: { in: categoryIds } },
            approvalStatus: SkillApprovalStatus.ACTIVE,
            currentLevel: WorkerLevel.SENIOR,
            workerProfileId: { not: profile.id },
            workerProfile: { isApprovedWorker: true },
          },
          include: {
            skill: { include: { category: true } },
            workerProfile: {
              include: {
                user: { select: { id: true, fullName: true, phone: true, city: true, avatarUrl: true } },
              },
            },
          },
          orderBy: { workerProfile: { ratingAvg: 'desc' } },
        })
      : Promise.resolve([]),
    prisma.booking.findMany({
      where: { supervisedJuniorId: profile.id },
      include: {
        service: { select: { id: true, name: true } },
        category: { select: { id: true, name: true } },
        requiredSkill: { select: { id: true, name: true } },
        assignedWorker: {
          include: {
            user: { select: { id: true, fullName: true, phone: true, city: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  const mentorMap = new Map<
    string,
    {
      workerProfileId: string;
      workerCode: string;
      fullName: string;
      phone: string;
      city: string;
      avatarUrl: string | null;
      bio: string | null;
      yearsOfExperience: number;
      ratingAvg: number;
      dutyStatus: string;
      categoryNames: string[];
      skillNames: string[];
    }
  >();

  for (const row of mentorSkillRows) {
    const wp = row.workerProfile;
    const prev = mentorMap.get(wp.id) || {
      workerProfileId: wp.id,
      workerCode: wp.workerCode,
      fullName: wp.user.fullName,
      phone: wp.user.phone,
      city: wp.city,
      avatarUrl: wp.user.avatarUrl || null,
      bio: wp.bio,
      yearsOfExperience: wp.yearsOfExperience ?? 0,
      ratingAvg: wp.ratingAvg,
      dutyStatus: wp.dutyStatus,
      categoryNames: [],
      skillNames: [],
    };
    if (!prev.categoryNames.includes(row.skill.category.name)) {
      prev.categoryNames.push(row.skill.category.name);
    }
    if (!prev.skillNames.includes(row.skill.name)) {
      prev.skillNames.push(row.skill.name);
    }
    mentorMap.set(wp.id, prev);
  }

  const supervisedServices = supervisedBookings.map((b) => {
    const wf = (b.workflowState as Record<string, unknown> | null) || {};
    const companion = (wf.juniorCompanion as Record<string, unknown> | undefined) || {};
    const eventTs = new Date(b.completedAt || b.scheduledStartAt || b.createdAt);
    const isCompleted = b.status === BookingStatus.COMPLETED || b.status === BookingStatus.CLOSED;
    return {
      bookingId: b.id,
      bookingCode: b.bookingCode,
      serviceName: b.service.name,
      categoryName: b.category.name,
      skillName: b.requiredSkill.name,
      status: b.status,
      bookingMode: b.bookingMode,
      dayOfWeek: eventTs.toLocaleDateString('en-IN', { weekday: 'long' }),
      dateLabel: eventTs.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      timeLabel: eventTs.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }),
      address: (companion.directAddress as string) || b.address,
      problemDescription: b.problemDescription,
      seniorMentor: {
        name: b.assignedWorker?.user?.fullName || (companion.seniorName as string) || 'Senior Mentor',
        workerCode: b.assignedWorker?.workerCode || (companion.seniorWorkerCode as string) || '',
        phone: b.assignedWorker?.user?.phone || (companion.seniorPhone as string) || null,
      },
      mentorNote: (companion.mentorNote as string) || null,
      juniorAckStatus: (companion.juniorAckStatus as string) || null,
      juniorReview: (wf.juniorReview as Record<string, unknown> | undefined) || null,
      juniorReviewPending: Boolean(isCompleted && !wf.juniorReview),
    };
  });

  const reviewedList = supervisedServices
    .map((s) => s.juniorReview)
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r.rating === 'number'));
  const avgMentorRating = reviewedList.length
    ? Number(
        (reviewedList.reduce((acc, r) => acc + Number(r.rating || 0), 0) / reviewedList.length).toFixed(1)
      )
    : null;
  const holdCount = reviewedList.filter((r) => r.recommendation === 'HOLD_EXTENSION').length;
  const completedJobsCount = supervisedServices.filter(
    (s) => s.status === BookingStatus.COMPLETED || s.status === BookingStatus.CLOSED
  ).length;

  const required = Math.max(
    MIN_SUPERVISED_SERVICES_FOR_SENIOR,
    primarySkill?.supervisedJobsRequired || MIN_SUPERVISED_SERVICES_FOR_SENIOR
  );
  const completed = primarySkill?.supervisedJobsCompleted ?? 0;

  return {
    isJunior: juniorSkills.length > 0,
    isPromotedToSenior: seniorSkills.length > 0 && juniorSkills.length === 0,
    progress: {
      completed,
      required,
      remaining: Math.max(0, required - completed),
      pct: Math.min(100, Math.round((completed / required) * 100)),
      mentorNotes: primarySkill?.mentorNotes || null,
      primarySkillName: primarySkill?.skill?.name || null,
      primaryCategoryName: primarySkill?.skill?.category?.name || null,
    },
    categoryMentors: Array.from(mentorMap.values()),
    supervisedServices,
    levelHistory: profile.levelHistory.map((h) => ({
      id: h.id,
      skillName: h.skill.name,
      previousLevel: h.previousLevel,
      newLevel: h.newLevel,
      reason: h.reason,
      changedByName: h.changedBy.fullName,
      createdAt: h.createdAt,
    })),
    stats: {
      totalAssigned: supervisedServices.length,
      completedCount: completedJobsCount,
      reviewedCount: reviewedList.length,
      avgMentorRating,
      holdCount,
    },
  };
}
