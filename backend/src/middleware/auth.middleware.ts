import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../config/db';
import { Role } from '@prisma/client';
import { AUTH_USER_SELECT, AuthUserPayload } from '../utils/userSelect';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUserPayload;
    }
  }
}

async function authenticateWithToken(
  token: string | undefined,
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (!token) {
    return res.status(401).json({ status: 'fail', message: 'Authentication required. Token is missing.' });
  }

  let decoded: { userId: string };
  try {
    decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as { userId: string };
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return res.status(401).json({ status: 'fail', message: 'Token expired', code: 'TOKEN_EXPIRED' });
    }
    return res.status(401).json({ status: 'fail', message: 'Invalid or malformed token.' });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: AUTH_USER_SELECT,
    });

    if (!user) {
      return res.status(401).json({ status: 'fail', message: 'User belonging to this token no longer exists.' });
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

export const authenticate = (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice('Bearer '.length) : undefined;
  return authenticateWithToken(token, req, res, next);
};

export const authorize = (allowedRoles: Role[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ status: 'fail', message: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        status: 'fail',
        message: 'Forbidden: You do not have permissions to perform this action.',
      });
    }
    return next();
  };
};
