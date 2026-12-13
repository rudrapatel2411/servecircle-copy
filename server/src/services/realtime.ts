import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { AccountStatus, UserRole, WorkerRequestStatus } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { recordWorkerHeartbeat } from './presenceService.js';

interface SocketAuthData {
  userId: string;
  role: UserRole;
  workerProfileId: string | null;
}

let ioInstance: SocketIOServer | null = null;
const activeUserSockets = new Map<string, Set<string>>();

export function getIO(): SocketIOServer | null {
  return ioInstance;
}

export function isRoomConnected(room: string): boolean {
  if (!ioInstance) return false;
  const roomSet = ioInstance.sockets.adapter.rooms.get(room);
  return Boolean(roomSet && roomSet.size > 0);
}

export function emitToRoom(room: string, event: string, payload: unknown): boolean {
  if (!ioInstance) return false;
  if (!isRoomConnected(room)) return false;
  ioInstance.to(room).emit(event, payload);
  return true;
}

async function authenticateSocket(socket: Socket): Promise<SocketAuthData> {
  const rawAuth =
    (socket.handshake.auth?.token as string | undefined) ||
    (typeof socket.handshake.headers.authorization === 'string' &&
    socket.handshake.headers.authorization.startsWith('Bearer ')
      ? socket.handshake.headers.authorization.slice(7).trim()
      : undefined);

  if (!rawAuth) {
    throw new Error('UNAUTHORIZED');
  }

  const decoded = jwt.verify(rawAuth, env.jwtSecret) as { sub: string; role: UserRole; jti: string };
  const session = await prisma.userSession.findUnique({
    where: { jti: decoded.jti },
    include: {
      user: {
        include: { workerProfile: true },
      },
    },
  });

  if (!session || session.revokedAt || session.expiresAt <= new Date()) {
    throw new Error('SESSION_REVOKED');
  }
  if (
    session.user.accountStatus === AccountStatus.SUSPENDED ||
    session.user.accountStatus === AccountStatus.DEACTIVATED
  ) {
    throw new Error('ACCOUNT_DISABLED');
  }

  return {
    userId: session.user.id,
    role: session.user.role,
    workerProfileId: session.user.workerProfile?.id ?? null,
  };
}

/**
 * Queries current valid (non-expired, pending) requests for a worker on reconnect/sync.
 */
export async function getValidPendingWorkerRequests(workerProfileId: string) {
  const now = new Date();
  const rows = await prisma.workerBookingRequest.findMany({
    where: {
      workerProfileId,
      status: WorkerRequestStatus.PENDING,
      expiresAt: { gt: now },
      booking: {
        status: { in: ['SEARCHING', 'PENDING_WORKER_ACCEPTANCE'] },
      },
    },
    include: {
      booking: {
        include: {
          service: true,
          category: true,
        },
      },
    },
    orderBy: { notifiedAt: 'desc' },
  });

  return rows.map((r) => ({
    requestId: r.id,
    bookingId: r.bookingId,
    bookingCode: r.booking.bookingCode,
    bookingMode: r.bookingMode,
    serviceName: r.booking.service.name,
    categoryName: r.booking.category.name,
    workDescription: r.booking.problemDescription,
    approxLocation: `${r.booking.city} (${r.booking.landmark || 'Service Zone'})`,
    distanceKm: r.distanceKm,
    estimatedEarning: r.estimatedEarning,
    expiresAt: r.expiresAt.toISOString(),
    scheduledStartAt: r.booking.scheduledStartAt?.toISOString() ?? null,
    priority: r.bookingMode === 'FAST' ? 'URGENT' : 'HIGH',
  }));
}

export function initRealtimeServer(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.clientOrigin,
      credentials: true,
    },
    path: '/socket.io',
  });

  io.use(async (socket, next) => {
    try {
      const auth = await authenticateSocket(socket);
      socket.data.auth = auth;
      next();
    } catch (err) {
      next(new Error(err instanceof Error ? err.message : 'UNAUTHORIZED'));
    }
  });

  io.on('connection', async (socket) => {
    const auth = socket.data.auth as SocketAuthData;
    await socket.join(`user:${auth.userId}`);
    if (auth.workerProfileId) {
      await socket.join(`worker:${auth.workerProfileId}`);
    }
    if (auth.role === UserRole.ADMIN) {
      await socket.join('admin:ops');
    }
    if (auth.role === UserRole.MANAGER) {
      await socket.join(`manager:${auth.userId}`);
    }

    const set = activeUserSockets.get(auth.userId) || new Set<string>();
    set.add(socket.id);
    activeUserSockets.set(auth.userId, set);

    if (auth.workerProfileId) {
      await prisma.workerProfile
        .update({
          where: { id: auth.workerProfileId },
          data: { socketConnected: true },
        })
        .catch(() => {});

      const pendingRequests = await getValidPendingWorkerRequests(auth.workerProfileId).catch(() => []);
      socket.emit('booking:requests:sync', { requests: pendingRequests });
    }

    // Worker periodic socket heartbeat & live GPS sync
    socket.on(
      'worker:heartbeat',
      async (coords?: {
        latitude?: number;
        longitude?: number;
        accuracyMeters?: number;
        locationPermissionState?: string;
      }) => {
        if (!auth.workerProfileId) return;
        await recordWorkerHeartbeat({
          userId: auth.userId,
          latitude: coords?.latitude,
          longitude: coords?.longitude,
          accuracyMeters: coords?.accuracyMeters,
          locationPermissionState: coords?.locationPermissionState,
        }).catch(() => {});
      }
    );

    socket.on('disconnect', async () => {
      const sockets = activeUserSockets.get(auth.userId);
      if (sockets) {
        sockets.delete(socket.id);
        if (sockets.size === 0) {
          activeUserSockets.delete(auth.userId);
        }
      }

      if (auth.workerProfileId && !isRoomConnected(`worker:${auth.workerProfileId}`)) {
        await prisma.workerProfile
          .update({
            where: { id: auth.workerProfileId },
            data: { socketConnected: false },
          })
          .catch(() => {});
      }
    });
  });

  ioInstance = io;
  return io;
}

export function closeRealtimeServer() {
  if (ioInstance) {
    ioInstance.close();
    ioInstance = null;
  }
  activeUserSockets.clear();
}
