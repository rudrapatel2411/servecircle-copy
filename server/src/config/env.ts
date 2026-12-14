import 'dotenv/config';

const rawClientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const allowedOrigins = rawClientOrigin
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL || '',
  jwtSecret: process.env.JWT_SECRET || 'servecircle-dev-jwt-secret-change-in-production-2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientOrigin: rawClientOrigin,
  allowedOrigins: allowedOrigins.length > 0 ? allowedOrigins : ['http://localhost:5173'],
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  geminiFallbackModel: (process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.8-flash').trim(),
  aiDailyUserLimit: Math.max(1, Number(process.env.AI_DAILY_USER_LIMIT || 40)),
  aiDailyPhotoLimit: Math.max(1, Number(process.env.AI_DAILY_PHOTO_LIMIT || 10)),
  aiDailyGlobalLimit: Math.max(10, Number(process.env.AI_DAILY_GLOBAL_LIMIT || 400)),
  aiTimeoutMs: Math.max(4000, Number(process.env.AI_TIMEOUT_MS || 18000)),
};
