import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/errors';

export const errorHandler = (
  err: AppError | Error,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const status = err instanceof AppError ? err.statusCode : 500;
  const code = err instanceof AppError ? err.code : undefined;
  const message = err.message || 'Internal Server Error';

  console.error(`[ERROR] ${req.method} ${req.url} :`, err);

  res.status(status).json({
    status: 'error',
    message,
    code,
    ...(process.env.NODE_ENV === 'development' ? { stack: err.stack } : {}),
  });
};
