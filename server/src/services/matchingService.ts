import {
  BookingMode,
  BookingStatus,
  MatchingSessionStatus,
  NotificationPriority,
  Prisma,
  WorkerRequestStatus,
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { getCommercialConfig, getMatchingConfig, type MatchingConfig } from './configService.js';
import { maskCustomerArea } from './geoService.js';
import { enqueueNotificationOutbox, flushNotificationOutbox } from './outboxService.js';
import { evaluateWorkerFastEligibility, queryBoundingBoxSeniorWorkers } from './presenceService.js';
import { emitToRoom } from './realtime.js';

type DbClient = Prisma.TransactionClient | typeof prisma;

let schedulerTimer: NodeJS.Timeout | null = null;
let schedulerRunning = false;

/**
 * Creates the persistent MatchingSession for a FAST booking and computes Stage 1 timings.
 */
export async function createFastMatchingSession(
  bookingId: string,
  tx: DbClient = prisma,
  overrideConfig?: Partial<MatchingConfig>
) {
  const baseConfig = await getMatchingConfig(tx);
  const config: MatchingConfig = { ...baseConfig, ...overrideConfig };
  const radii = config.stageRadiiKm.length > 0 ? config.stageRadiiKm : [4, 8, 15];
  const durations = config.stageDurationsSec.length > 0 ? config.stageDurationsSec : [45, 45, 60];

  const now = new Date();
  const stage1DurationSec = durations[0] ?? 45;
  const deadlineSec = config.maxDeadlineSec ?? 150;

  const nextExpansionAt = new Date(now.getTime() + stage1DurationSec * 1000);
  const deadlineAt = new Date(now.getTime() + deadlineSec * 1000);

  return tx.matchingSession.create({
    data: {
      bookingId,
      status: MatchingSessionStatus.ACTIVE,
      currentStage: 1,
      currentRadiusKm: radii[0],
      stageConfig: config as unknown as Prisma.InputJsonValue,
      startedAt: now,
      nextExpansionAt: nextExpansionAt > deadlineAt ? deadlineAt : nextExpansionAt,
      deadlineAt,
      diagnostics: { stages: [] } as Prisma.InputJsonValue,
    },
  });
}

/**
 * Dispatches eligible non-duplicate worker requests for the current stage of a MatchingSession.
 */
export async function dispatchMatchingStage(sessionId: string): Promise<{
  dispatchedCount: number;
  expiredNoWorker: boolean;
}> {
  const outcome = await prisma.$transaction(async (tx) => {
    const lockedSessions = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "matching_sessions" WHERE "id" = ${sessionId} FOR UPDATE
    `;
    if (lockedSessions.length === 0) {
      return { dispatchedCount: 0, expiredNoWorker: false };
    }

    const session = await tx.matchingSession.findUnique({
      where: { id: sessionId },
      include: {
        booking: {
          include: {
            service: true,
            category: true,
            workerRequests: { select: { workerProfileId: true } },
          },
        },
      },
    });

    if (!session || session.status !== MatchingSessionStatus.ACTIVE) {
      return { dispatchedCount: 0, expiredNoWorker: false };
    }

    const booking = session.booking;
    if (booking.bookingMode !== BookingMode.FAST || booking.status !== BookingStatus.SEARCHING) {
      await tx.matchingSession.update({
        where: { id: session.id },
        data: {
          status: MatchingSessionStatus.CANCELLED,
          endedAt: new Date(),
          endReason: `Booking moved to ${booking.status}`,
        },
      });
      return { dispatchedCount: 0, expiredNoWorker: false };
    }

    const now = new Date();
    const cfg = (session.stageConfig as unknown as MatchingConfig) || (await getMatchingConfig(tx));

    if (now >= session.deadlineAt) {
      await closeSessionNoWorkerFound(session.id, booking.id, booking.customerId, booking.bookingCode, booking.service.name, tx);
      return { dispatchedCount: 0, expiredNoWorker: true };
    }

    const alreadyNotifiedIds = booking.workerRequests.map((r) => r.workerProfileId);
    const boundingCandidates = await queryBoundingBoxSeniorWorkers(
      {
        requiredSkillId: booking.requiredSkillId,
        targetLat: booking.latitude,
        targetLng: booking.longitude,
        radiusKm: session.currentRadiusKm,
        excludeWorkerIds: alreadyNotifiedIds,
        now,
      },
      tx
    );

    const eligibleWorkers: Array<{
      worker: (typeof boundingCandidates)[number];
      distanceKm: number;
    }> = [];
    const skippedReasons: Array<{ workerId: string; reasons: string[] }> = [];

    for (const worker of boundingCandidates) {
      const check = evaluateWorkerFastEligibility({
        worker,
        requiredSkillId: booking.requiredSkillId,
        targetLat: booking.latitude,
        targetLng: booking.longitude,
        maxRadiusKm: session.currentRadiusKm,
        now,
        requireLiveSocket: cfg.requireLiveSocket !== false,
      });

      if (check.eligible && check.distanceKm !== null) {
        eligibleWorkers.push({ worker, distanceKm: check.distanceKm });
      } else {
        skippedReasons.push({ workerId: worker.id, reasons: check.reasons });
      }
    }

    // Sort by preference, distance + strike priority penalty, then rating
    eligibleWorkers.sort((a, b) => {
      if (booking.preferredWorkerId) {
        if (a.worker.id === booking.preferredWorkerId) return -1;
        if (b.worker.id === booking.preferredWorkerId) return 1;
      }
      const scoreA = a.distanceKm + (a.worker.matchingPriorityPenalty || 0) * 0.15;
      const scoreB = b.distanceKm + (b.worker.matchingPriorityPenalty || 0) * 0.15;
      if (Math.abs(scoreA - scoreB) > 0.001) return scoreA - scoreB;
      return b.worker.ratingAvg - a.worker.ratingAvg;
    });

    const requestExpirySec = cfg.requestExpirySec ?? 60;
    const rawExpires = new Date(now.getTime() + requestExpirySec * 1000);
    const expiresAt = rawExpires > session.deadlineAt ? session.deadlineAt : rawExpires;

    const commercialCfg = await getCommercialConfig(tx);
    const commissionPct = ((booking.subscriptionSnapshot as Record<string, unknown>)?.commissionPctDemo as number) ?? commercialCfg.defaultCommissionPct;
    const estimatedEarning = Math.max(
      1,
      Math.round((booking.baseAmount + booking.requirementsDelta) * (1 - commissionPct / 100))
    );
    const approxLocation = maskCustomerArea(booking.city, booking.address, booking.landmark);

    let dispatchedCount = 0;
    for (const { worker, distanceKm } of eligibleWorkers) {
      const createdReq = await tx.workerBookingRequest
        .create({
          data: {
            bookingId: booking.id,
            matchingSessionId: session.id,
            workerProfileId: worker.id,
            bookingMode: BookingMode.FAST,
            stageNumber: session.currentStage,
            radiusKm: session.currentRadiusKm,
            distanceKm,
            estimatedEarning,
            status: WorkerRequestStatus.PENDING,
            expiresAt,
            eligibilitySnapshot: {
              stageNumber: session.currentStage,
              radiusKm: session.currentRadiusKm,
              distanceKm,
              skillId: booking.requiredSkillId,
              checkedAt: now.toISOString(),
            },
          },
        })
        .catch(() => null);

      if (!createdReq) continue;
      dispatchedCount++;

      const payload = {
        requestId: createdReq.id,
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        bookingMode: BookingMode.FAST,
        serviceName: booking.service.name,
        categoryName: booking.category.name,
        workDescription: booking.problemDescription,
        approxLocation,
        distanceKm,
        estimatedEarning,
        stageNumber: session.currentStage,
        radiusKm: session.currentRadiusKm,
        expiresAt: expiresAt.toISOString(),
      };

      await enqueueNotificationOutbox(
        {
          userId: worker.userId,
          bookingId: booking.id,
          eventType: 'booking:fast_request',
          room: `worker:${worker.id}`,
          priority: NotificationPriority.URGENT,
          title: `Urgent FAST Job: ${booking.service.name}`,
          message: `${approxLocation} · ${distanceKm.toFixed(1)} km away · Est. ₹${estimatedEarning}`,
          category: booking.category.name,
          actionUrl: '/worker/jobs',
          expiresAt,
          metadata: payload,
          payload,
          dedupeKey: `fast_req:${booking.id}:${worker.id}`,
        },
        tx
      );
    }

    const prevDiag = (session.diagnostics as { stages?: unknown[] } | null) || {};
    const stages = Array.isArray(prevDiag.stages) ? prevDiag.stages : [];
    stages.push({
      stage: session.currentStage,
      radiusKm: session.currentRadiusKm,
      evaluatedAt: now.toISOString(),
      boundingCandidates: boundingCandidates.length,
      dispatchedCount,
      skippedReasons,
    });

    await tx.matchingSession.update({
      where: { id: session.id },
      data: {
        diagnostics: { stages } as unknown as Prisma.InputJsonValue,
      },
    });

    return { dispatchedCount, expiredNoWorker: false };
  });

  await flushNotificationOutbox();
  return outcome;
}

async function closeSessionNoWorkerFound(
  sessionId: string,
  bookingId: string,
  customerId: string,
  bookingCode: string,
  serviceName: string,
  tx: DbClient
) {
  const now = new Date();
  await tx.matchingSession.update({
    where: { id: sessionId },
    data: {
      status: MatchingSessionStatus.EXPIRED_NO_WORKER,
      endedAt: now,
      endReason: 'Matching deadline reached with no worker acceptance',
    },
  });

  await tx.booking.updateMany({
    where: { id: bookingId, status: BookingStatus.SEARCHING },
    data: { status: BookingStatus.NO_WORKER_FOUND },
  });

  await tx.bookingStatusHistory.create({
    data: {
      bookingId,
      fromStatus: BookingStatus.SEARCHING,
      toStatus: BookingStatus.NO_WORKER_FOUND,
      actorRole: 'SYSTEM',
      note: 'Maximum FAST matching radius (15 km) and deadline reached with no worker acceptance.',
    },
  });

  const pendingReqs = await tx.workerBookingRequest.findMany({
    where: { bookingId, status: WorkerRequestStatus.PENDING },
    include: { workerProfile: true },
  });

  if (pendingReqs.length > 0) {
    await tx.workerBookingRequest.updateMany({
      where: { id: { in: pendingReqs.map((r) => r.id) } },
      data: {
        status: WorkerRequestStatus.EXPIRED,
        respondedAt: now,
        responseNote: 'Booking search deadline expired',
      },
    });

    for (const r of pendingReqs) {
      await enqueueNotificationOutbox(
        {
          userId: r.workerProfile.userId,
          bookingId,
          eventType: 'booking:request_removed',
          room: `worker:${r.workerProfileId}`,
          priority: NotificationPriority.NORMAL,
          title: 'Request Expired',
          message: `FAST request for ${serviceName} (${bookingCode}) expired.`,
          payload: { requestId: r.id, bookingId, reason: 'EXPIRED' },
          dedupeKey: `fast_expired_deadline:${r.id}`,
          persistInApp: false,
        },
        tx
      );
    }
  }

  await enqueueNotificationOutbox(
    {
      userId: customerId,
      bookingId,
      eventType: 'booking:status_updated',
      room: `user:${customerId}`,
      priority: NotificationPriority.HIGH,
      title: 'No Nearby Worker Available Right Now',
      message: `We searched up to 15 km for ${serviceName} (${bookingCode}), but no pro accepted in time. Try ADVANCE scheduling for a guaranteed slot.`,
      actionUrl: '/customer/bookings',
      metadata: {
        bookingId,
        bookingCode,
        status: BookingStatus.NO_WORKER_FOUND,
        offerAdvanceFallback: true,
      },
      payload: {
        bookingId,
        bookingCode,
        status: BookingStatus.NO_WORKER_FOUND,
        offerAdvanceFallback: true,
      },
      dedupeKey: `no_worker:${bookingId}`,
    },
    tx
  );
}

/**
 * Advances due MatchingSessions across stages (4 km -> 8 km -> 15 km), expires timed-out requests
 * without penalizing workers, and flushes pending outbox events.
 */
export async function processDueMatchingSessionsAndExpiries() {
  const now = new Date();

  // Single fast probe so idle ticks cost 1 lightweight query instead of 3+ queries and a transaction
  const [probe] = await prisma.$queryRaw<
    Array<{ has_exp: boolean; has_due: boolean; has_outbox: boolean }>
  >`
    SELECT
      EXISTS(
        SELECT 1 FROM "worker_booking_requests"
        WHERE "status" = 'PENDING' AND "expiresAt" <= ${now}
      ) AS has_exp,
      EXISTS(
        SELECT 1 FROM "matching_sessions"
        WHERE "status" = 'ACTIVE' AND ("deadlineAt" <= ${now} OR "nextExpansionAt" <= ${now})
      ) AS has_due,
      EXISTS(
        SELECT 1 FROM "notification_outbox"
        WHERE "status" IN ('PENDING', 'FAILED') AND "nextRetryAt" <= ${now} AND "attempts" < "maxAttempts"
      ) AS has_outbox
  `;

  if (probe && !probe.has_exp && !probe.has_due && !probe.has_outbox) {
    return;
  }

  // 1. Expire individual timed-out PENDING WorkerBookingRequests (no penalty to worker!)
  const expiredRequests = probe?.has_exp !== false
    ? await prisma.workerBookingRequest.findMany({
    where: {
      status: WorkerRequestStatus.PENDING,
      expiresAt: { lte: now },
    },
    include: {
      workerProfile: true,
      booking: { select: { id: true, bookingCode: true, bookingMode: true, status: true, customerId: true, service: { select: { name: true } } } },
    },
    take: 100,
  })
    : [];

  if (expiredRequests.length > 0) {
    await prisma.$transaction(async (tx) => {
      for (const req of expiredRequests) {
        const res = await tx.workerBookingRequest.updateMany({
          where: { id: req.id, status: WorkerRequestStatus.PENDING },
          data: {
            status: WorkerRequestStatus.EXPIRED,
            respondedAt: now,
            responseNote: 'Request window expired (no penalty)',
          },
        });
        if (res.count === 0) continue;

        await enqueueNotificationOutbox(
          {
            userId: req.workerProfile.userId,
            bookingId: req.bookingId,
            eventType: 'booking:request_removed',
            room: `worker:${req.workerProfileId}`,
            priority: NotificationPriority.LOW,
            title: 'Job Request Expired',
            message: `Request for ${req.booking.service.name} expired.`,
            payload: { requestId: req.id, bookingId: req.bookingId, reason: 'EXPIRED' },
            dedupeKey: `req_expired:${req.id}`,
            persistInApp: false,
          },
          tx
        );

        // If ADVANCE booking's pending worker didn't respond in time, transition to WORKER_REJECTED for reassignment
        if (
          req.booking.bookingMode === BookingMode.ADVANCE &&
          req.booking.status === BookingStatus.PENDING_WORKER_ACCEPTANCE
        ) {
          await tx.booking.updateMany({
            where: { id: req.bookingId, status: BookingStatus.PENDING_WORKER_ACCEPTANCE },
            data: { status: BookingStatus.WORKER_REJECTED },
          });
          await tx.bookingStatusHistory.create({
            data: {
              bookingId: req.bookingId,
              fromStatus: BookingStatus.PENDING_WORKER_ACCEPTANCE,
              toStatus: BookingStatus.WORKER_REJECTED,
              actorRole: 'SYSTEM',
              note: 'Assigned ADVANCE worker did not respond before expiry; eligible for reassignment or reschedule.',
            },
          });
        }
      }
    });
  }

  // 2. Process ACTIVE MatchingSessions whose nextExpansionAt or deadlineAt is due
  const dueSessions = probe?.has_due !== false
    ? await prisma.matchingSession.findMany({
    where: {
      status: MatchingSessionStatus.ACTIVE,
      OR: [{ deadlineAt: { lte: now } }, { nextExpansionAt: { lte: now } }],
    },
    include: {
      booking: { include: { service: true } },
    },
    take: 50,
  })
    : [];

  for (const session of dueSessions) {
    if (now >= session.deadlineAt) {
      await prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "matching_sessions" WHERE "id" = ${session.id} AND "status" = 'ACTIVE' FOR UPDATE
        `;
        if (locked.length === 0) return;
        await closeSessionNoWorkerFound(
          session.id,
          session.bookingId,
          session.booking.customerId,
          session.booking.bookingCode,
          session.booking.service.name,
          tx
        );
      });
      continue;
    }

    const cfg = (session.stageConfig as unknown as MatchingConfig) || (await getMatchingConfig());
    const radii = cfg.stageRadiiKm.length > 0 ? cfg.stageRadiiKm : [4, 8, 15];
    const durations = cfg.stageDurationsSec.length > 0 ? cfg.stageDurationsSec : [45, 45, 60];

    if (session.currentStage < radii.length) {
      const nextStage = session.currentStage + 1;
      const nextRadiusKm = radii[nextStage - 1];
      const nextDurationSec = durations[nextStage - 1] ?? 60;
      const candidateNextExp = new Date(now.getTime() + nextDurationSec * 1000);
      const nextExpansionAt = candidateNextExp > session.deadlineAt ? session.deadlineAt : candidateNextExp;

      const updated = await prisma.matchingSession.updateMany({
        where: {
          id: session.id,
          status: MatchingSessionStatus.ACTIVE,
          currentStage: session.currentStage,
        },
        data: {
          currentStage: nextStage,
          currentRadiusKm: nextRadiusKm,
          nextExpansionAt,
        },
      });

      if (updated.count > 0) {
        emitToRoom(`user:${session.booking.customerId}`, 'booking:matching_stage', {
          bookingId: session.bookingId,
          bookingCode: session.booking.bookingCode,
          stage: nextStage,
          radiusKm: nextRadiusKm,
        });
        await dispatchMatchingStage(session.id);
      }
    }
  }

  // 3. Flush due NotificationOutbox events
  if (probe?.has_outbox !== false) {
    await flushNotificationOutbox();
  }
}

export function startMatchingScheduler(intervalMs = 8000) {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(async () => {
    if (schedulerRunning) return;
    schedulerRunning = true;
    try {
      await processDueMatchingSessionsAndExpiries();
    } catch (err) {
      console.error('[MatchingScheduler]', err);
    } finally {
      schedulerRunning = false;
    }
  }, intervalMs);
}

export function stopMatchingScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
