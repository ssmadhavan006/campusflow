import { Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import { AppError } from '../utils/errors';
import { env } from '../config/env';

export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
) => {
  let status = err instanceof AppError ? err.statusCode : 500;
  let code = err instanceof AppError ? err.code : undefined;
  let message = err.message || 'Internal Server Error';

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      status = 409;
      message = 'A record with those unique details already exists.';
      code = 'UNIQUE_CONFLICT';
    } else if (err.code === 'P2003') {
      status = 409;
      message = 'Cannot complete operation because dependent records exist.';
      code = 'FOREIGN_KEY_CONFLICT';
    } else if (err.code === 'P2025') {
      status = 404;
      message = 'Requested record not found.';
      code = 'NOT_FOUND';
    }
  }

  console.error(`[ERROR] ${req.method} ${req.url} :`, err);

  res.status(status).json({
    status: status >= 500 ? 'error' : 'fail',
    message,
    code,
    ...(env.IS_DEVELOPMENT ? { stack: err.stack } : {}),
  });
};
