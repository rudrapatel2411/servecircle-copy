import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { UserRole } from '@prisma/client';
import { env } from '../config/env.js';
import { asyncHandler } from '../lib/errors.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { handleCustomerAiChat } from '../services/aiService.js';
import { getCustomerAiUsage } from '../services/aiUsageService.js';

export const aiRouter = Router();

// Customer-only AI assistant (strictly blocked for Worker, Admin, B2B roles)
aiRouter.use(requireAuth, requireRole(UserRole.CUSTOMER));

const aiPerMinuteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.nodeEnv === 'test' ? 100 : 12,
  keyGenerator: (req) => req.auth?.userId || req.ip || 'anon',
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many AI messages in a minute. Please wait a few seconds and try again.',
    code: 'AI_RATE_LIMITED',
  },
});

const chatRequestSchema = z.object({
  message: z.string().trim().max(1500).default(''),
  language: z.enum(['en', 'hi', 'gu']).default('en'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(1500),
      })
    )
    .max(12)
    .optional(),
  location: z
    .object({
      city: z.string().trim().max(80).optional(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
    })
    .optional(),
  image: z
    .object({
      mimeType: z.string().trim().max(40),
      base64Data: z.string().min(16).max(2_350_000),
      fileName: z.string().trim().max(120).optional(),
    })
    .optional(),
});

aiRouter.get(
  '/status',
  asyncHandler(async (req, res) => {
    const usage = await getCustomerAiUsage(req.auth!.userId);
    res.json({
      enabled: true,
      modelConfigured: Boolean(env.geminiApiKey),
      remainingDailyRequests: usage.remainingUserRequests,
      remainingDailyPhotos: usage.remainingUserPhotos,
      dailyLimit: usage.dailyUserLimit,
      photoLimit: usage.dailyPhotoLimit,
      persistentStore: usage.persistentStore,
      supportedLanguages: ['en', 'hi', 'gu'],
      maxImageSizeMb: 1.5,
    });
  })
);

aiRouter.post(
  '/chat',
  aiPerMinuteLimiter,
  asyncHandler(async (req, res) => {
    const data = chatRequestSchema.parse(req.body || {});
    const firstName = req.auth!.fullName?.split(/\s+/)[0] || 'Customer';
    const result = await handleCustomerAiChat({
      userId: req.auth!.userId,
      firstName,
      message: data.message,
      history: data.history,
      language: data.language,
      location: data.location,
      image: data.image,
    });
    res.json(result);
  })
);
