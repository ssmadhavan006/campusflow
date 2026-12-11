import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../config/db';
import { canManageEvent } from '../domain/authz';
import { corsOriginValidator } from '../utils/cors';
import { setRealtimeNotificationEmitter } from '../utils/notify';

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let io: SocketIOServer | null = null;

// shortcut: single-instance map; behind multiple replicas move to a Socket.IO Redis adapter.
const userConnectionCount = new Map<string, number>();
const MAX_CONNECTIONS_PER_USER = 10;

interface AuthenticatedSocket extends Socket {
  userId?: string;
}

export function initSocket(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: corsOriginValidator,
      credentials: true,
    },
  });

  setRealtimeNotificationEmitter(emitToUser);

  io.use((socket: AuthenticatedSocket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) {
        return next(new Error('Authentication required.'));
      }
      const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as { userId: string };
      socket.userId = decoded.userId;
      return next();
    } catch {
      return next(new Error('Invalid or expired token.'));
    }
  });

  io.on('connection', (socket: AuthenticatedSocket) => {
    const userId = socket.userId;
    if (!userId) {
      socket.disconnect(true);
      return;
    }

    const currentCount = userConnectionCount.get(userId) || 0;
    if (currentCount >= MAX_CONNECTIONS_PER_USER) {
      socket.disconnect(true);
      return;
    }
    userConnectionCount.set(userId, currentCount + 1);

    socket.on('disconnect', () => {
      const count = userConnectionCount.get(userId) || 1;
      if (count <= 1) {
        userConnectionCount.delete(userId);
      } else {
        userConnectionCount.set(userId, count - 1);
      }
    });

    socket.join(`user:${userId}`);

    socket.on('event:join', async (eventId: string) => {
      if (typeof eventId !== 'string' || !uuidRegex.test(eventId)) return;
      try {
        const [user, event] = await Promise.all([
          prisma.user.findUnique({ where: { id: userId }, select: { role: true } }),
          prisma.event.findUnique({ where: { id: eventId }, select: { id: true, clubId: true, organizerId: true } }),
        ]);
        if (user && event && (await canManageEvent(event, userId, user.role))) {
          socket.join(`event:${eventId}`);
        }
      } catch {
        // Ignore transient lookup failures; room join is best-effort live updates.
      }
    });

    socket.on('event:leave', (eventId: string) => {
      if (typeof eventId === 'string' && uuidRegex.test(eventId)) {
        socket.leave(`event:${eventId}`);
      }
    });
  });

  return io;
}

export function emitToUser(userId: string, event: string, payload: unknown) {
  io?.to(`user:${userId}`).emit(event, payload);
}

export function emitToEvent(eventId: string, event: string, payload: unknown) {
  io?.to(`event:${eventId}`).emit(event, payload);
}
