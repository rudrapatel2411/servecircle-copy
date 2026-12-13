import { NotificationChannel, NotificationPriority, OutboxStatus, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { emitToRoom, getIO } from './realtime.js';

type DbClient = Prisma.TransactionClient | typeof prisma;

export interface OutboxEnqueueInput {
  userId: string;
  bookingId?: string;
  eventType: string;
  room: string;
  priority?: NotificationPriority;
  title: string;
  message: string;
  category?: string;
  actionUrl?: string;
  expiresAt?: Date;
  metadata?: Prisma.InputJsonValue;
  payload: Prisma.InputJsonValue;
  dedupeKey: string;
  persistInApp?: boolean;
}

/**
 * Atomically persists an in-app notification (optional) AND a durable NotificationOutbox row
 * keyed by dedupeKey so retries never create duplicate requests or notifications.
 */
export async function enqueueNotificationOutbox(
  input: OutboxEnqueueInput,
  db: DbClient = prisma
) {
  const priority = input.priority ?? NotificationPriority.NORMAL;

  if (input.persistInApp !== false) {
    await db.notification.create({
      data: {
        userId: input.userId,
        type: input.eventType,
        title: input.title,
        message: input.message,
        metadata: input.metadata ?? undefined,
        channel: NotificationChannel.IN_APP,
        priority,
        bookingId: input.bookingId ?? null,
        category: input.category ?? null,
        actionUrl: input.actionUrl ?? null,
        expiresAt: input.expiresAt ?? null,
      },
    });
  }

  return db.notificationOutbox.upsert({
    where: { dedupeKey: input.dedupeKey },
    update: {},
    create: {
      userId: input.userId,
      bookingId: input.bookingId ?? null,
      eventType: input.eventType,
      room: input.room,
      priority,
      payload: input.payload,
      dedupeKey: input.dedupeKey,
      status: OutboxStatus.PENDING,
      nextRetryAt: new Date(),
    },
  });
}

/**
 * Flushes due PENDING/FAILED outbox events over Socket.IO with retry backoff.
 * Returns count of delivered and deferred events for observability/testing.
 */
export async function flushNotificationOutbox(limit = 50): Promise<{ delivered: number; deferred: number }> {
  const now = new Date();
  const hasDue = await prisma.notificationOutbox.findFirst({
    where: {
      status: { in: [OutboxStatus.PENDING, OutboxStatus.FAILED] },
      nextRetryAt: { lte: now },
      attempts: { lt: 5 },
    },
    select: { id: true },
  });
  if (!hasDue) {
    return { delivered: 0, deferred: 0 };
  }

  const dueEvents = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "notification_outbox"
      WHERE "status" IN ('PENDING', 'FAILED')
        AND "nextRetryAt" <= ${now}
        AND "attempts" < "maxAttempts"
      ORDER BY "createdAt" ASC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    `;
    if (rows.length === 0) return [];
    return tx.notificationOutbox.findMany({
      where: { id: { in: rows.map((r) => r.id) } },
    });
  });

  let delivered = 0;
  let deferred = 0;
  const io = getIO();

  for (const evt of dueEvents) {
    let ok = false;
    let errReason = 'Socket.IO server not initialized';

    if (io) {
      ok = emitToRoom(evt.room, evt.eventType, {
        ...(evt.payload as Record<string, unknown>),
        outboxId: evt.id,
        eventType: evt.eventType,
        priority: evt.priority,
      });
      if (!ok) {
        errReason = `Target room ${evt.room} has no active connected socket`;
      }
    }

    if (ok) {
      await prisma.notificationOutbox.update({
        where: { id: evt.id },
        data: {
          status: OutboxStatus.DELIVERED,
          attempts: evt.attempts + 1,
          deliveredAt: new Date(),
          lastError: null,
        },
      });
      delivered++;
    } else {
      const nextAttempts = evt.attempts + 1;
      const isDead = nextAttempts >= evt.maxAttempts;
      const backoffMs = Math.min(30000, Math.pow(2, nextAttempts) * 1000);
      await prisma.notificationOutbox.update({
        where: { id: evt.id },
        data: {
          status: isDead ? OutboxStatus.DEAD : OutboxStatus.FAILED,
          attempts: nextAttempts,
          nextRetryAt: new Date(Date.now() + backoffMs),
          lastError: errReason,
        },
      });
      deferred++;
    }
  }

  return { delivered, deferred };
}
