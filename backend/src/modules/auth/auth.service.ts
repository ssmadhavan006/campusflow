import bcrypt from 'bcrypt';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { prisma } from '../../config/db';
import { env } from '../../config/env';
import { Role } from '@prisma/client';
import { logAudit } from '../../utils/audit';
import { AUTH_USER_SELECT, AuthUserPayload } from '../../utils/userSelect';
import { createUserAccount } from '../../domain/users';
import { sendPasswordResetEmail } from '../../utils/email';
import { BadRequestError, ServiceUnavailableError, UnauthorizedError } from '../../utils/errors';

export class AuthService {
  static generateAccessToken(userId: string, email: string, role: Role) {
    return jwt.sign({ userId, email, role }, env.JWT_SECRET, { expiresIn: '15m' });
  }

  static generateRefreshTokenString() {
    return crypto.randomBytes(40).toString('hex');
  }

  private static async createSession(user: AuthUserPayload) {
    const accessToken = this.generateAccessToken(user.id, user.email, user.role);
    const refreshToken = this.generateRefreshTokenString();

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await prisma.refreshToken.create({
      data: {
        token: refreshToken,
        userId: user.id,
        expiresAt,
      },
    });

    await logAudit(user.id, 'USER_LOGIN', 'User', user.id);

    return { user, accessToken, refreshToken };
  }

  static async register(data: {
    email: string;
    passwordHash: string;
    name: string;
    rollNumber?: string;
    department?: string;
    class?: string;
    section?: string;
  }) {
    const user = await createUserAccount(
      {
        email: data.email,
        password: data.passwordHash,
        name: data.name,
        rollNumber: data.rollNumber,
        department: data.department,
        class: data.class,
        section: data.section,
        role: Role.STUDENT,
      },
      {
        id: true,
        email: true,
        name: true,
        role: true,
        class: true,
        section: true,
      }
    );

    await logAudit(user.id, 'USER_REGISTER', 'User', user.id, { role: user.role });

    return user;
  }

  static async login(email: string, password: string) {
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      select: { ...AUTH_USER_SELECT, passwordHash: true },
    });

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    const authUser: Record<string, unknown> = { ...user };
    delete authUser.passwordHash;
    return this.createSession(authUser as AuthUserPayload);
  }

  static async logout(token: string) {
    const refreshTokenRecord = await prisma.refreshToken.findUnique({
      where: { token },
    });

    if (refreshTokenRecord) {
      await prisma.refreshToken.update({
        where: { id: refreshTokenRecord.id },
        data: { revoked: true },
      });
      await logAudit(refreshTokenRecord.userId, 'USER_LOGOUT', 'RefreshToken', refreshTokenRecord.id);
    }
  }

  static async refresh(token: string) {
    const tokenRecord = await prisma.refreshToken.findUnique({
      where: { token },
      include: { user: true },
    });

    if (!tokenRecord) {
      throw new UnauthorizedError('Invalid refresh token.');
    }

    if (tokenRecord.revoked || tokenRecord.replacedByTokenId || tokenRecord.expiresAt < new Date()) {
      await prisma.refreshToken.updateMany({
        where: { userId: tokenRecord.userId, revoked: false },
        data: { revoked: true },
      });

      await logAudit(
        tokenRecord.userId,
        'REFRESH_TOKEN_THEFT_DETECTED',
        'RefreshToken',
        tokenRecord.id,
        { token }
      );

      throw new UnauthorizedError('Security alert: Refresh token reuse detected. Access revoked.');
    }

    const user = tokenRecord.user;
    const newAccessToken = this.generateAccessToken(user.id, user.email, user.role);
    const newRefreshTokenString = this.generateRefreshTokenString();

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    const newRefreshTokenRecord = await prisma.refreshToken.create({
      data: {
        token: newRefreshTokenString,
        userId: user.id,
        expiresAt,
      },
    });

    await prisma.refreshToken.update({
      where: { id: tokenRecord.id },
      data: {
        revoked: true,
        replacedByTokenId: newRefreshTokenRecord.id,
      },
    });

    await logAudit(user.id, 'REFRESH_TOKEN_ROTATE', 'RefreshToken', tokenRecord.id);

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshTokenString,
    };
  }

  static async googleLogin(email: string, name: string) {
    const normalizedEmail = email.toLowerCase();
    let user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: AUTH_USER_SELECT,
    });

    let isNewUser = false;

    if (!user) {
      isNewUser = true;
      const passwordHash = await bcrypt.hash(crypto.randomUUID(), 10);

      user = await prisma.user.create({
        data: {
          email: normalizedEmail,
          name,
          passwordHash,
          role: env.ADMIN_EMAILS.includes(normalizedEmail) ? Role.ADMIN : Role.STUDENT,
          isVerified: true,
        },
        select: AUTH_USER_SELECT,
      });
      await logAudit(user.id, 'USER_REGISTER', 'User', user.id);
    } else if (
      (user.role === Role.STUDENT && (!user.rollNumber || !user.department)) ||
      ((user.role === Role.FACULTY || user.role === Role.HOD) && !user.department)
    ) {
      isNewUser = true;
    }

    const session = await this.createSession(user);
    return { ...session, isNewUser };
  }

  static async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    currentRefreshToken?: string
  ) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true },
    });
    if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new UnauthorizedError('Current password is incorrect.');
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    const rotatedRefreshToken = this.generateRefreshTokenString();
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash: newHash } });

      // Revoke every other active session; rotate the caller's cookie cleanly so refresh never trips reuse detection.
      await tx.refreshToken.updateMany({
        where: {
          userId,
          revoked: false,
          ...(currentRefreshToken ? { token: { not: currentRefreshToken } } : {}),
        },
        data: { revoked: true },
      });

      const created = await tx.refreshToken.create({
        data: { token: rotatedRefreshToken, userId, expiresAt },
      });

      if (currentRefreshToken) {
        await tx.refreshToken.updateMany({
          where: { token: currentRefreshToken, userId, revoked: false },
          data: { revoked: true, replacedByTokenId: created.id },
        });
      }
    });

    await logAudit(userId, 'USER_CHANGE_PASSWORD', 'User', userId);
    return { refreshToken: rotatedRefreshToken };
  }

  static async forgotPassword(email: string) {
    const normalizedEmail = email.toLowerCase().trim();
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, email: true },
    });
    if (!user) return;

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await prisma.$transaction(async (tx) => {
      await tx.authToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.authToken.create({
        data: { userId: user.id, tokenHash, expiresAt },
      });
    });

    const resetUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}/reset-password?token=${rawToken}`;
    try {
      await sendPasswordResetEmail(user.email, resetUrl);
    } catch (err) {
      console.error('[PASSWORD_RESET_EMAIL_ERROR]', err);
      throw new ServiceUnavailableError('Unable to send password reset email right now.');
    }

    await logAudit(user.id, 'USER_PASSWORD_RESET_REQUEST', 'User', user.id);
  }

  static async resetPassword(rawToken: string, newPassword: string) {
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const record = await prisma.authToken.findUnique({ where: { tokenHash } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestError('Reset link is invalid or has expired.');
    }

    const newHash = await bcrypt.hash(newPassword, 10);

    await prisma.$transaction(async (tx) => {
      const { count } = await tx.authToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (count === 0) {
        throw new BadRequestError('Reset link has already been used.');
      }

      await tx.user.update({ where: { id: record.userId }, data: { passwordHash: newHash } });
      await tx.refreshToken.updateMany({
        where: { userId: record.userId, revoked: false },
        data: { revoked: true },
      });
    });

    await logAudit(record.userId, 'USER_PASSWORD_RESET', 'User', record.userId);
  }
}
