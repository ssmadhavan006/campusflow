import bcrypt from 'bcrypt';
import { prisma } from '../config/db';
import { env } from '../config/env';
import { AuthService } from '../modules/auth/auth.service';
import * as auditModule from '../utils/audit';
import { verifyGoogleIdToken } from '../utils/googleAuth';
import { BadRequestError, ServiceUnavailableError, UnauthorizedError } from '../utils/errors';

describe('account recovery, password rotation, and optional google oauth', () => {
  const originalGoogleId = env.GOOGLE_CLIENT_ID;

  beforeEach(() => {
    jest.spyOn(auditModule, 'logAudit').mockResolvedValue(undefined);
  });

  afterEach(() => {
    env.GOOGLE_CLIENT_ID = originalGoogleId;
    jest.restoreAllMocks();
  });

  it('returns 503 when GOOGLE_CLIENT_ID is unset', async () => {
    env.GOOGLE_CLIENT_ID = '';
    await expect(verifyGoogleIdToken('dummy')).rejects.toThrow(ServiceUnavailableError);
  });

  it('rotates current refresh cookie and revokes other sessions on changePassword', async () => {
    const hash = await bcrypt.hash('oldpass1', 10);
    jest.spyOn(prisma.user, 'findUnique').mockResolvedValue({ id: 'u-1', passwordHash: hash } as never);

    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const create = jest.fn().mockResolvedValue({ id: 'rt-new' });
    const userUpdate = jest.fn().mockResolvedValue({});
    jest.spyOn(prisma, '$transaction').mockImplementation(((fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        user: { update: userUpdate },
        refreshToken: { updateMany, create },
      })) as never);

    const result = await AuthService.changePassword('u-1', 'oldpass1', 'newpass2', 'old-cookie');
    expect(result.refreshToken).toBeTruthy();
    expect(result.refreshToken).not.toBe('old-cookie');
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: 'u-1', token: { not: 'old-cookie' } }),
      })
    );
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ token: 'old-cookie', userId: 'u-1' }),
        data: expect.objectContaining({ revoked: true, replacedByTokenId: 'rt-new' }),
      })
    );
  });

  it('rejects wrong current password on changePassword', async () => {
    const hash = await bcrypt.hash('oldpass1', 10);
    jest.spyOn(prisma.user, 'findUnique').mockResolvedValue({ id: 'u-1', passwordHash: hash } as never);
    await expect(AuthService.changePassword('u-1', 'wrongpass', 'newpass2')).rejects.toThrow(UnauthorizedError);
  });

  it('rejects expired or already-used reset tokens', async () => {
    jest.spyOn(prisma.authToken, 'findUnique').mockResolvedValueOnce({
      id: 'at-1',
      userId: 'u-1',
      usedAt: null,
      expiresAt: new Date(Date.now() - 1000),
    } as never);
    await expect(AuthService.resetPassword('rawtokenvalue123', 'newpass123')).rejects.toThrow(BadRequestError);

    jest.spyOn(prisma.authToken, 'findUnique').mockResolvedValueOnce({
      id: 'at-2',
      userId: 'u-1',
      usedAt: new Date(),
      expiresAt: new Date(Date.now() + 60000),
    } as never);
    await expect(AuthService.resetPassword('rawtokenvalue123', 'newpass123')).rejects.toThrow(BadRequestError);
  });
});
