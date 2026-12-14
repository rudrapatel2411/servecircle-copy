import { Prisma } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';

interface MemoryUsageEntry {
  requestCount: number;
  photoCount: number;
  lastRequestAt: number;
}

const memoryUserUsage = new Map<string, MemoryUsageEntry>();
const memoryGlobalUsage = new Map<string, number>();
let tableMissingWarned = false;
let tableMissingBackoffUntil = 0;

/**
 * Returns the current date string (YYYY-MM-DD) in Pacific Time (America/Los_Angeles),
 * aligned with Google AI Studio free-tier RPD midnight PT resets.
 */
export function getAiQuotaDateKey(now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export interface AiQuotaSnapshot {
  dateKey: string;
  userRequests: number;
  userPhotos: number;
  globalRequests: number;
  remainingUserRequests: number;
  remainingUserPhotos: number;
  remainingGlobalRequests: number;
  dailyUserLimit: number;
  dailyPhotoLimit: number;
  dailyGlobalLimit: number;
  persistentStore: boolean;
}

export interface AiQuotaCheckResult {
  allowed: boolean;
  reasonCode?: 'USER_DAILY_LIMIT' | 'USER_PHOTO_LIMIT' | 'GLOBAL_DAILY_LIMIT';
  message?: string;
  snapshot: AiQuotaSnapshot;
}

function isMissingTableError(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2021') {
    return true;
  }
  const msg = err instanceof Error ? err.message : '';
  return msg.includes('ai_usage_logs') && msg.toLowerCase().includes('does not exist');
}

function warnMissingTableOnce() {
  if (tableMissingWarned) return;
  tableMissingWarned = true;
  console.warn(
    '[AiUsageService] Table "ai_usage_logs" is not migrated yet; falling back to in-memory daily quota counters until "npx prisma migrate deploy" is applied.'
  );
}

function buildSnapshot(params: {
  dateKey: string;
  userRequests: number;
  userPhotos: number;
  globalRequests: number;
  persistentStore: boolean;
}): AiQuotaSnapshot {
  return {
    dateKey: params.dateKey,
    userRequests: params.userRequests,
    userPhotos: params.userPhotos,
    globalRequests: params.globalRequests,
    remainingUserRequests: Math.max(0, env.aiDailyUserLimit - params.userRequests),
    remainingUserPhotos: Math.max(0, env.aiDailyPhotoLimit - params.userPhotos),
    remainingGlobalRequests: Math.max(0, env.aiDailyGlobalLimit - params.globalRequests),
    dailyUserLimit: env.aiDailyUserLimit,
    dailyPhotoLimit: env.aiDailyPhotoLimit,
    dailyGlobalLimit: env.aiDailyGlobalLimit,
    persistentStore: params.persistentStore,
  };
}

function pruneOldMemoryKeys(currentDateKey: string) {
  for (const key of memoryUserUsage.keys()) {
    if (!key.endsWith(`:${currentDateKey}`)) {
      memoryUserUsage.delete(key);
    }
  }
  for (const key of memoryGlobalUsage.keys()) {
    if (key !== currentDateKey) {
      memoryGlobalUsage.delete(key);
    }
  }
}

export async function getCustomerAiUsage(userId: string): Promise<AiQuotaSnapshot> {
  const dateKey = getAiQuotaDateKey();

  if (Date.now() < tableMissingBackoffUntil) {
    pruneOldMemoryKeys(dateKey);
    const entry = memoryUserUsage.get(`${userId}:${dateKey}`);
    return buildSnapshot({
      dateKey,
      userRequests: entry?.requestCount ?? 0,
      userPhotos: entry?.photoCount ?? 0,
      globalRequests: memoryGlobalUsage.get(dateKey) ?? 0,
      persistentStore: false,
    });
  }

  try {
    const userRow = await prisma.aiUsageLog.findUnique({
      where: { userId_dateKey: { userId, dateKey } },
    });
    const globalAgg = await prisma.aiUsageLog.aggregate({
      where: { dateKey },
      _sum: { requestCount: true },
    });

    return buildSnapshot({
      dateKey,
      userRequests: userRow?.requestCount ?? 0,
      userPhotos: userRow?.photoCount ?? 0,
      globalRequests: globalAgg._sum.requestCount ?? 0,
      persistentStore: true,
    });
  } catch (err) {
    if (!isMissingTableError(err)) throw err;
    warnMissingTableOnce();
    tableMissingBackoffUntil = Date.now() + 60_000;
    pruneOldMemoryKeys(dateKey);
    const entry = memoryUserUsage.get(`${userId}:${dateKey}`);
    return buildSnapshot({
      dateKey,
      userRequests: entry?.requestCount ?? 0,
      userPhotos: entry?.photoCount ?? 0,
      globalRequests: memoryGlobalUsage.get(dateKey) ?? 0,
      persistentStore: false,
    });
  }
}

/**
 * Checks whether the customer is within daily quotas before calling Gemini,
 * WITHOUT incrementing yet (call recordAiUsage on completion or consumed attempt).
 */
export async function checkCustomerAiQuota(
  userId: string,
  hasImage: boolean
): Promise<AiQuotaCheckResult> {
  const snapshot = await getCustomerAiUsage(userId);

  if (snapshot.globalRequests >= snapshot.dailyGlobalLimit) {
    return {
      allowed: false,
      reasonCode: 'GLOBAL_DAILY_LIMIT',
      message: 'Daily AI assistant capacity has been reached. Showing live catalog matches instead.',
      snapshot,
    };
  }
  if (snapshot.userRequests >= snapshot.dailyUserLimit) {
    return {
      allowed: false,
      reasonCode: 'USER_DAILY_LIMIT',
      message: `You have reached today's AI chat limit (${snapshot.dailyUserLimit} messages). Showing live catalog matches instead.`,
      snapshot,
    };
  }
  if (hasImage && snapshot.userPhotos >= snapshot.dailyPhotoLimit) {
    return {
      allowed: false,
      reasonCode: 'USER_PHOTO_LIMIT',
      message: `You have reached today's AI photo-scan limit (${snapshot.dailyPhotoLimit} photos). Try again tomorrow or describe the problem in text.`,
      snapshot,
    };
  }

  return { allowed: true, snapshot };
}

/**
 * Atomically records a consumed AI provider request in PostgreSQL (persists across Render restarts).
 * Falls back cleanly to memory only if the additive migration is not yet applied.
 */
export async function recordCustomerAiUsage(
  userId: string,
  hasImage: boolean
): Promise<AiQuotaSnapshot> {
  const dateKey = getAiQuotaDateKey();
  const now = new Date();

  const recordInMemory = () => {
    pruneOldMemoryKeys(dateKey);
    const memKey = `${userId}:${dateKey}`;
    const existing = memoryUserUsage.get(memKey) || {
      requestCount: 0,
      photoCount: 0,
      lastRequestAt: now.getTime(),
    };
    existing.requestCount += 1;
    if (hasImage) existing.photoCount += 1;
    existing.lastRequestAt = now.getTime();
    memoryUserUsage.set(memKey, existing);
    memoryGlobalUsage.set(dateKey, (memoryGlobalUsage.get(dateKey) ?? 0) + 1);
    return buildSnapshot({
      dateKey,
      userRequests: existing.requestCount,
      userPhotos: existing.photoCount,
      globalRequests: memoryGlobalUsage.get(dateKey) ?? 0,
      persistentStore: false,
    });
  };

  if (Date.now() < tableMissingBackoffUntil) {
    return recordInMemory();
  }

  try {
    await prisma.aiUsageLog.upsert({
      where: { userId_dateKey: { userId, dateKey } },
      update: {
        requestCount: { increment: 1 },
        ...(hasImage ? { photoCount: { increment: 1 } } : {}),
        lastRequestAt: now,
      },
      create: {
        userId,
        dateKey,
        requestCount: 1,
        photoCount: hasImage ? 1 : 0,
        lastRequestAt: now,
      },
    });
    return getCustomerAiUsage(userId);
  } catch (err) {
    if (!isMissingTableError(err)) throw err;
    warnMissingTableOnce();
    tableMissingBackoffUntil = Date.now() + 60_000;
    return recordInMemory();
  }
}
