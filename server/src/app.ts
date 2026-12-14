import http from 'node:http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './lib/errors.js';
import { prisma } from './lib/prisma.js';
import { authRouter } from './routes/authRoutes.js';
import { catalogRouter } from './routes/catalogRoutes.js';
import { workerRouter } from './routes/workerRoutes.js';
import { adminRouter } from './routes/adminRoutes.js';
import { managerRouter } from './routes/managerRoutes.js';
import { subscriptionRouter } from './routes/subscriptionRoutes.js';
import { bookingRouter } from './routes/bookingRoutes.js';
import { locationRouter } from './routes/locationRoutes.js';
import { walletRouter } from './routes/walletRoutes.js';
import { b2bRouter } from './routes/b2bRoutes.js';
import { aiRouter } from './routes/aiRoutes.js';
import { initRealtimeServer } from './services/realtime.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.allowedOrigins.length === 1 ? env.allowedOrigins[0] : env.allowedOrigins,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'servecircle-api', timestamp: new Date().toISOString() });
  });

  app.get('/api/health/db', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        ok: true,
        service: 'servecircle-api',
        db: 'connected',
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        ok: false,
        service: 'servecircle-api',
        db: 'unreachable',
        timestamp: new Date().toISOString(),
      });
    }
  });

  app.use('/api/auth', authRouter);
  app.use('/api/catalog', catalogRouter);
  app.use('/api/subscriptions', subscriptionRouter);
  app.use('/api/bookings', bookingRouter);
  app.use('/api/location', locationRouter);
  app.use('/api/wallet', walletRouter);
  app.use('/api/b2b', b2bRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/worker', workerRouter);
  app.use('/api/manager', managerRouter);
  app.use('/api/admin', adminRouter);

  app.use(errorHandler);
  return app;
}

export function createHttpServer() {
  const app = createApp();
  const server = http.createServer(app);
  initRealtimeServer(server);
  return { app, server };
}
