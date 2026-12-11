import { Request, Response, CookieOptions } from 'express';
import { AuthService } from './auth.service';
import { z } from 'zod';
import { verifyGoogleIdToken } from '../../utils/googleAuth';
import { asyncHandler, UnauthorizedError } from '../../utils/errors';
import { env } from '../../config/env';

export const RegisterSchema = z.object({
  body: z.object({
    email: z.string().email('Invalid email address'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    name: z.string().min(2, 'Name must be at least 2 characters'),
    rollNumber: z.string().optional(),
    department: z.string().optional(),
    class: z.string().optional(),
    section: z.string().optional(),
  }),
});

export const LoginSchema = z.object({
  body: z.object({
    email: z.string().email('Invalid email address'),
    password: z.string().min(1, 'Password is required'),
  }),
});

export const GoogleLoginSchema = z.object({
  body: z.object({
    token: z.string().min(1, 'Google ID token is required'),
  }),
});

export const ChangePasswordSchema = z.object({
  body: z.object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z.string().min(6, 'New password must be at least 6 characters'),
  }),
});

export const ForgotPasswordSchema = z.object({
  body: z.object({
    email: z.string().email('Invalid email address'),
  }),
});

export const ResetPasswordSchema = z.object({
  body: z.object({
    token: z.string().min(10, 'Reset token is invalid'),
    newPassword: z.string().min(6, 'Password must be at least 6 characters'),
  }),
});

const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const refreshCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.IS_PRODUCTION,
  sameSite: 'strict',
  path: '/api/auth',
};

const setRefreshTokenCookie = (res: Response, token: string) => {
  res.cookie('refreshToken', token, {
    ...refreshCookieOptions,
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
  });
};

const clearRefreshTokenCookie = (res: Response) => {
  res.clearCookie('refreshToken', refreshCookieOptions);
};

export class AuthController {
  static register = asyncHandler(async (req: Request, res: Response) => {
    const { email, password, name, rollNumber, department, class: classVal, section } = req.body;
    const user = await AuthService.register({
      email,
      passwordHash: password,
      name,
      rollNumber,
      department,
      class: classVal,
      section,
    });

    return res.status(201).json({
      status: 'success',
      data: { user },
    });
  });

  static login = asyncHandler(async (req: Request, res: Response) => {
    const { email, password } = req.body;
    const { user, accessToken, refreshToken } = await AuthService.login(email, password);

    setRefreshTokenCookie(res, refreshToken);

    return res.status(200).json({
      status: 'success',
      data: { user, accessToken },
    });
  });

  static googleLogin = asyncHandler(async (req: Request, res: Response) => {
    const { token } = req.body;
    const verified = await verifyGoogleIdToken(token);

    const { user, accessToken, refreshToken, isNewUser } = await AuthService.googleLogin(
      verified.email,
      verified.name
    );

    setRefreshTokenCookie(res, refreshToken);

    return res.status(200).json({
      status: 'success',
      data: { user, accessToken, isNewUser },
    });
  });

  static logout = asyncHandler(async (req: Request, res: Response) => {
    const refreshToken = req.cookies?.refreshToken;
    if (refreshToken) {
      await AuthService.logout(refreshToken);
    }

    clearRefreshTokenCookie(res);

    return res.status(200).json({
      status: 'success',
      message: 'Successfully logged out.',
    });
  });

  static refresh = asyncHandler(async (req: Request, res: Response) => {
    const oldRefreshToken = req.cookies?.refreshToken;
    if (!oldRefreshToken) {
      throw new UnauthorizedError('Refresh token is missing.');
    }

    try {
      const { accessToken, refreshToken: newRefreshToken } = await AuthService.refresh(oldRefreshToken);
      setRefreshTokenCookie(res, newRefreshToken);

      return res.status(200).json({
        status: 'success',
        data: { accessToken },
      });
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        clearRefreshTokenCookie(res);
      }
      throw error;
    }
  });

  static getMe = asyncHandler(async (req: Request, res: Response) => {
    return res.status(200).json({
      status: 'success',
      data: { user: req.user },
    });
  });

  static changePassword = asyncHandler(async (req: Request, res: Response) => {
    const { currentPassword, newPassword } = req.body;
    const { refreshToken } = await AuthService.changePassword(
      req.user!.id,
      currentPassword,
      newPassword,
      req.cookies?.refreshToken
    );
    setRefreshTokenCookie(res, refreshToken);
    return res.status(200).json({
      status: 'success',
      message: 'Password updated successfully.',
    });
  });

  static forgotPassword = asyncHandler(async (req: Request, res: Response) => {
    await AuthService.forgotPassword(req.body.email);
    return res.status(200).json({
      status: 'success',
      message: 'If an account matches that email, a password reset link has been sent.',
    });
  });

  static resetPassword = asyncHandler(async (req: Request, res: Response) => {
    await AuthService.resetPassword(req.body.token, req.body.newPassword);
    clearRefreshTokenCookie(res);
    return res.status(200).json({
      status: 'success',
      message: 'Password has been reset. You can now sign in with your new password.',
    });
  });
}
