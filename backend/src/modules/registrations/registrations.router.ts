import { Router } from 'express';
import {
  RegistrationsController,
  RegisterForEventSchema,
  VerifyPaymentSchema,
  SubmitReferenceSchema,
} from './registrations.controller';
import { validate } from '../../middleware/validate.middleware';
import { authenticate, authorize } from '../../middleware/auth.middleware';
import { writeRateLimiter, generalRateLimiter } from '../../middleware/rateLimit.middleware';
import { Role } from '@prisma/client';

const router = Router();

router.post(
  '/',
  authenticate,
  authorize([Role.STUDENT, Role.ADMIN]),
  writeRateLimiter,
  validate(RegisterForEventSchema),
  RegistrationsController.register
);
router.get('/me', authenticate, authorize([Role.STUDENT, Role.ADMIN]), generalRateLimiter, RegistrationsController.getMy);
router.get(
  '/event/:eventId',
  authenticate,
  authorize([Role.STUDENT, Role.FACULTY, Role.ADMIN]),
  generalRateLimiter,
  RegistrationsController.getByEvent
);
router.put('/:id/cancel', authenticate, writeRateLimiter, RegistrationsController.cancel);
router.post(
  '/:id/submit-reference',
  authenticate,
  authorize([Role.STUDENT, Role.ADMIN]),
  writeRateLimiter,
  validate(SubmitReferenceSchema),
  RegistrationsController.submitReference
);
router.post(
  '/:id/verify-payment',
  authenticate,
  authorize([Role.FACULTY, Role.HOD, Role.ADMIN]),
  writeRateLimiter,
  validate(VerifyPaymentSchema),
  RegistrationsController.verifyPayment
);

export default router;
