import { Router } from 'express';
import {
  AuthController,
  RegisterSchema,
  LoginSchema,
  GoogleLoginSchema,
  ChangePasswordSchema,
  ForgotPasswordSchema,
  ResetPasswordSchema,
} from './auth.controller';
import { validate } from '../../middleware/validate.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import { authRateLimiter, sessionRateLimiter } from '../../middleware/rateLimit.middleware';

const router = Router();

router.post('/register', authRateLimiter, validate(RegisterSchema), AuthController.register);
router.post('/login', authRateLimiter, validate(LoginSchema), AuthController.login);
router.post('/google-login', authRateLimiter, validate(GoogleLoginSchema), AuthController.googleLogin);
router.post('/logout', sessionRateLimiter, AuthController.logout);
router.post('/refresh', sessionRateLimiter, AuthController.refresh);
router.post('/forgot-password', authRateLimiter, validate(ForgotPasswordSchema), AuthController.forgotPassword);
router.post('/reset-password', authRateLimiter, validate(ResetPasswordSchema), AuthController.resetPassword);
router.post(
  '/change-password',
  authenticate,
  authRateLimiter,
  validate(ChangePasswordSchema),
  AuthController.changePassword
);
router.get('/me', authenticate, AuthController.getMe);

export default router;
