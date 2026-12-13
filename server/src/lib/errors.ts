import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';

export class AppError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;

  constructor(statusCode: number, message: string, code = 'BAD_REQUEST', details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: err.errors.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const fields = Array.isArray((err.meta as any)?.target) ? (err.meta as any).target.join(', ') : 'record';
      return res.status(409).json({
        error: `This ${fields} is already in use by another account.`,
        code: 'DUPLICATE_RECORD',
      });
    }
    if (err.code === 'P2025') {
      return res.status(404).json({
        error: 'Requested record was not found.',
        code: 'NOT_FOUND',
      });
    }
    if (err.code === 'P2024') {
      return res.status(503).json({
        error: 'Database pool is busy right now. Please retry in a moment.',
        code: 'DB_POOL_BUSY',
      });
    }
  }

  if (err instanceof Prisma.PrismaClientInitializationError) {
    console.error('[PrismaInitError]', err.message);
    return res.status(503).json({
      error: 'Temporary database connection limit reached. Please retry.',
      code: 'DB_UNAVAILABLE',
    });
  }

  if (err instanceof Prisma.PrismaClientUnknownRequestError && err.message.includes('EMAXCONNSESSION')) {
    console.error('[PrismaPoolError]', err.message);
    return res.status(503).json({
      error: 'Database pool is busy right now. Please retry in a moment.',
      code: 'DB_POOL_BUSY',
    });
  }

  const anyErr = err as { type?: string; status?: number };
  if (anyErr?.type === 'entity.too.large' || anyErr?.status === 413) {
    return res.status(413).json({
      error: 'Uploaded image is too large. Please select a smaller photo.',
      code: 'PAYLOAD_TOO_LARGE',
    });
  }

  console.error('[ServerError]', err);
  return res.status(500).json({
    error: 'Internal server error',
    code: 'INTERNAL_ERROR',
  });
}
