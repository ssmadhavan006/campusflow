import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';

interface RateLimitInfo {
  count: number;
  resetTime: number;
}

const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;

const getClientIp = (req: Request): string =>
  req.ip || req.socket?.remoteAddress || 'unknown-ip';

export const rateLimiter = (options: {
  windowMs: number;
  max: number;
  message: string;
  enabled?: boolean;
}) => {
  // Per-limiter store so independent rate limiters and tests do not collide.
  const store = new Map<string, RateLimitInfo>();
  let lastCleanup = Date.now();

  return (req: Request, res: Response, next: NextFunction) => {
    if (options.enabled === false) {
      return next();
    }

    const now = Date.now();
    if (now - lastCleanup >= CLEANUP_INTERVAL_MS) {
      lastCleanup = now;
      for (const [key, info] of store.entries()) {
        if (now > info.resetTime) {
          store.delete(key);
        }
      }
    }

    const ip = getClientIp(req);
    const storeKey = `${ip}:${options.windowMs}`;
    const existing = store.get(storeKey);

    if (!existing || now > existing.resetTime) {
      store.set(storeKey, { count: 1, resetTime: now + options.windowMs });
      return next();
    }

    existing.count += 1;

    if (existing.count > options.max) {
      return res.status(429).json({
        status: 'fail',
        message: options.message,
      });
    }

    return next();
  };
};

export const authRateLimiter = rateLimiter({
  windowMs: 60 * 1000,
  max: 5,
  message: 'Too many authentication attempts from this IP. Please try again after 1 minute.',
  enabled: !env.IS_TEST,
});

export const sessionRateLimiter = rateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Too many session refresh attempts. Please wait a moment.',
  enabled: !env.IS_TEST,
});

export const scanRateLimiter = rateLimiter({
  windowMs: 10 * 1000,
  max: 10,
  message: 'Too many ticket scan attempts. Please slow down.',
  enabled: !env.IS_TEST,
});

export const writeRateLimiter = rateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Too many write requests. Please try again after 1 minute.',
  enabled: !env.IS_TEST,
});

export const generalRateLimiter = rateLimiter({
  windowMs: 60 * 1000,
  max: 100,
  message: 'Too many requests. Please try again after 1 minute.',
  enabled: !env.IS_TEST,
});
