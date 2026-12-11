import request from 'supertest';
import app from '../app';
import { prisma } from '../config/db';
import { env } from '../config/env';

describe('Google OAuth Login Integration Test', () => {
  const originalClientId = env.GOOGLE_CLIENT_ID;
  const createdEmails: string[] = [];

  beforeAll(() => {
    env.GOOGLE_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    env.GOOGLE_CLIENT_ID = originalClientId;
    if (createdEmails.length > 0) {
      const users = await prisma.user.findMany({
        where: { email: { in: createdEmails } },
        select: { id: true },
      });
      const userIds = users.map((u) => u.id);
      if (userIds.length > 0) {
        await prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } });
      }
      await prisma.user.deleteMany({
        where: { email: { in: createdEmails } },
      });
    }
    await prisma.$disconnect();
  });

  it('allows google login with any verified email domain', async () => {
    const validEmail = `student-${Date.now()}@gmail.com`;
    createdEmails.push(validEmail);

    jest.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        email: validEmail,
        email_verified: 'true',
        name: 'Regular Google User',
        aud: env.GOOGLE_CLIENT_ID,
      }),
    } as Response);

    const successRes = await request(app)
      .post('/api/auth/google-login')
      .send({ token: 'mocked_id_token' });

    expect(successRes.status).toBe(200);
    expect(successRes.body.data.user.email).toBe(validEmail);
    expect(successRes.body.data.isNewUser).toBe(true);
  });
});
