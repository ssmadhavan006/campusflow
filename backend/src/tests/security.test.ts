import { describe, it, expect } from '@jest/globals';
import { prisma } from '../config/db';
import { AuthService } from '../modules/auth/auth.service';

describe('Refresh Token Rotation & Theft Prevention Test', () => {
  let userId: string | undefined;

  afterEach(async () => {
    if (userId) {
      await prisma.auditLog.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
      userId = undefined;
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('rotates active tokens, blocks replay attempts, and revokes all sessions', async () => {
    const email = `test-sec-${Date.now()}@campusflow.com`;
    const name = 'Security Test User';
    const password = 'password123';

    const user = await AuthService.register({
      email,
      passwordHash: password,
      name,
    });
    userId = user.id;

    const loginRes = await AuthService.login(email, password);
    const t1 = loginRes.refreshToken;

    const t1Record = await prisma.refreshToken.findUnique({ where: { token: t1 } });
    expect(t1Record).toBeDefined();
    expect(t1Record?.revoked).toBe(false);

    const refreshRes = await AuthService.refresh(t1);
    const t2 = refreshRes.refreshToken;

    const [t1RecordPost, t2RecordPost] = await Promise.all([
      prisma.refreshToken.findUnique({ where: { token: t1 } }),
      prisma.refreshToken.findUnique({ where: { token: t2 } }),
    ]);

    expect(t1RecordPost?.revoked).toBe(true);
    expect(t1RecordPost?.replacedByTokenId).toBe(t2RecordPost?.id);
    expect(t2RecordPost?.revoked).toBe(false);

    await expect(AuthService.refresh(t1)).rejects.toThrow('Security alert');

    const activeTokens = await prisma.refreshToken.findMany({
      where: { userId: user.id, revoked: false },
    });
    expect(activeTokens.length).toBe(0);

    const theftLogs = await prisma.auditLog.findMany({
      where: { userId: user.id, action: 'REFRESH_TOKEN_THEFT_DETECTED' },
    });
    expect(theftLogs.length).toBe(1);
  });
});
