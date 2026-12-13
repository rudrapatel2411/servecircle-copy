import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AccountStatus, UserRole } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { TtlCache } from '../lib/ttlCache.js';
import { computeWorkerAccess, type WorkerAccessSummary } from '../services/permissionService.js';

interface CachedSessionRecord {
  jti: string;
  revokedAt: Date | null;
  expiresAt: Date;
  user: {
    id: string;
    role: UserRole;
    email: string;
    fullName: string;
    accountStatus: AccountStatus;
  };
}

const sessionCache = new TtlCache<CachedSessionRecord | null>(800);
const SESSION_CACHE_TTL_MS = 15_000;

export function invalidateSessionCache(jti?: string) {
  if (jti) {
    sessionCache.del(jti);
  } else {
    sessionCache.clear();
  }
}

export async function getValidatedAuthSession(jti: string): Promise<CachedSessionRecord | null> {
  const cached = sessionCache.get(jti);
  if (cached !== undefined) {
    if (!cached || cached.revokedAt || cached.expiresAt <= new Date()) {
      sessionCache.del(jti);
      return null;
    }
    return cached;
  }

  const session = await prisma.userSession.findUnique({
    where: { jti },
    select: {
      jti: true,
      revokedAt: true,
      expiresAt: true,
      user: {
        select: {
          id: true,
          role: true,
          email: true,
          fullName: true,
          accountStatus: true,
        },
      },
    },
  });

  if (!session || session.revokedAt || session.expiresAt <= new Date()) {
    return null;
  }

  sessionCache.set(jti, session, SESSION_CACHE_TTL_MS);
  return session;
}

export interface AuthContext {
  userId: string;
  role: UserRole;
  jti: string;
  email: string;
  fullName: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      workerAccess?: WorkerAccessSummary;
    }
  }
}

interface JwtPayload {
  sub: string;
  role: UserRole;
  jti: string;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

    if (!token) {
      throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
    }

    let decoded: JwtPayload;
    try {
      decoded = jwt.verify(token, env.jwtSecret) as JwtPayload;
    } catch {
      throw new AppError(401, 'Invalid or expired token', 'INVALID_TOKEN');
    }

    const session = await getValidatedAuthSession(decoded.jti);

    if (!session) {
      throw new AppError(401, 'Session expired or revoked. Please sign in again.', 'SESSION_REVOKED');
    }

    if (session.user.accountStatus === AccountStatus.SUSPENDED || session.user.accountStatus === AccountStatus.DEACTIVATED) {
      throw new AppError(403, 'Account is suspended or deactivated', 'ACCOUNT_DISABLED');
    }

    req.auth = {
      userId: session.user.id,
      role: session.user.role,
      jti: session.jti,
      email: session.user.email,
      fullName: session.user.fullName,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      return next(new AppError(401, 'Authentication required', 'UNAUTHORIZED'));
    }
    if (!roles.includes(req.auth.role)) {
      return next(new AppError(403, 'You do not have permission to perform this action', 'FORBIDDEN'));
    }
    next();
  };
}

export type WorkerCapability =
  | 'canAccessTraining'
  | 'canAccessJobRequests'
  | 'canAccessSchedule'
  | 'canAccessEarnings'
  | 'canAccessIndependentJobs';

export function requireWorkerCapability(capability: WorkerCapability) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.auth || req.auth.role !== UserRole.WORKER) {
        throw new AppError(403, 'Worker access required', 'FORBIDDEN');
      }
      const access = await computeWorkerAccess(req.auth.userId);
      req.workerAccess = access;
      if (!access[capability]) {
        throw new AppError(
          403,
          access.lockReason || 'Your current worker level or skill approval does not permit this operation.',
          'WORKER_CAPABILITY_LOCKED',
          { capability, workerStatus: access.workerStatus, allowedMenus: access.allowedMenus }
        );
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
