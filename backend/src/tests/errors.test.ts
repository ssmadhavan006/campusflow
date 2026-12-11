import { Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/errors';
import { errorHandler } from '../middleware/error.middleware';

describe('errorHandler', () => {
  const makeRes = () => {
    const status = jest.fn().mockReturnThis();
    const json = jest.fn();
    return { status, json } as unknown as Response & {
      status: jest.Mock;
      json: jest.Mock;
    };
  };

  const req = { method: 'GET', url: '/api/test' } as Request;
  const next = jest.fn() as NextFunction;

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  it.each([
    [new BadRequestError('bad input', 'BAD_INPUT'), 400, 'fail', 'BAD_INPUT'],
    [new UnauthorizedError('expired', 'TOKEN_EXPIRED'), 401, 'fail', 'TOKEN_EXPIRED'],
    [new ForbiddenError('no access'), 403, 'fail', undefined],
    [new NotFoundError('missing'), 404, 'fail', undefined],
    [new ConflictError('duplicate'), 409, 'fail', undefined],
  ])('maps AppError %p to status %i', (err, expectedStatus, expectedJsend, expectedCode) => {
    const res = makeRes();
    errorHandler(err, req, res, next);

    expect(res.status).toHaveBeenCalledWith(expectedStatus);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: expectedJsend,
        message: err.message,
        code: expectedCode,
      })
    );
  });

  it.each([
    ['P2002', 409, 'UNIQUE_CONFLICT'],
    ['P2003', 409, 'FOREIGN_KEY_CONFLICT'],
    ['P2025', 404, 'NOT_FOUND'],
  ])('translates Prisma %s error to HTTP %i', (prismaCode, expectedStatus, expectedCode) => {
    const res = makeRes();
    const err = new Prisma.PrismaClientKnownRequestError('prisma err', {
      code: prismaCode,
      clientVersion: '5.0.0',
    });

    errorHandler(err, req, res, next);

    expect(res.status).toHaveBeenCalledWith(expectedStatus);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'fail',
        code: expectedCode,
      })
    );
  });

  it('maps unexpected errors to HTTP 500 with error status', () => {
    const res = makeRes();
    errorHandler(new Error('boom'), req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'error',
        message: 'boom',
      })
    );
  });
});
