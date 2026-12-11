import { rateLimiter } from '../middleware/rateLimit.middleware';
import { Request, Response } from 'express';

describe('rateLimiter', () => {
  const makeReqRes = (ip = '192.168.1.100') => {
    const next = jest.fn();
    const req = { ip, socket: {} } as unknown as Request;
    const statusMock = jest.fn().mockReturnThis();
    const jsonMock = jest.fn();
    const res = { status: statusMock, json: jsonMock } as unknown as Response;
    return { req, res, next, statusMock, jsonMock };
  };

  it('allows requests up to max and returns 429 once exceeded', () => {
    const middleware = rateLimiter({
      windowMs: 5000,
      max: 2,
      message: 'Too many requests.',
    });

    const { req, res, next, statusMock, jsonMock } = makeReqRes();

    middleware(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);

    middleware(req, res, next);
    expect(next).toHaveBeenCalledTimes(2);

    middleware(req, res, next);
    expect(statusMock).toHaveBeenCalledWith(429);
    expect(jsonMock).toHaveBeenCalledWith({
      status: 'fail',
      message: 'Too many requests.',
    });
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('isolates counts per limiter instance and per IP', () => {
    const limiterA = rateLimiter({ windowMs: 5000, max: 1, message: 'A' });
    const limiterB = rateLimiter({ windowMs: 5000, max: 1, message: 'B' });

    const client1 = makeReqRes('10.0.0.1');
    const client2 = makeReqRes('10.0.0.2');

    limiterA(client1.req, client1.res, client1.next);
    limiterB(client1.req, client1.res, client1.next);
    limiterA(client2.req, client2.res, client2.next);

    expect(client1.next).toHaveBeenCalledTimes(2);
    expect(client2.next).toHaveBeenCalledTimes(1);
    expect(client1.statusMock).not.toHaveBeenCalled();
  });

  it('bypasses rate limiting when enabled is false', () => {
    const middleware = rateLimiter({
      windowMs: 5000,
      max: 1,
      message: 'Blocked',
      enabled: false,
    });
    const { req, res, next, statusMock } = makeReqRes();

    middleware(req, res, next);
    middleware(req, res, next);
    middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(3);
    expect(statusMock).not.toHaveBeenCalled();
  });
});
