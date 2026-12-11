import { Router } from 'express';
import { ODController, RevokeODSchema } from './od.controller';
import { authenticate, authorize } from '../../middleware/auth.middleware';
import { validate } from '../../middleware/validate.middleware';
import { generalRateLimiter, writeRateLimiter } from '../../middleware/rateLimit.middleware';
import { Role } from '@prisma/client';

const router = Router();

// Public verification of a printed OD letter. Intentionally unauthenticated and rate-limited.
router.get('/verify/:verificationId', generalRateLimiter, ODController.verify);

router.post(
  '/approve-event/:eventId',
  authenticate,
  authorize([Role.HOD, Role.ADMIN]),
  writeRateLimiter,
  ODController.approve
);
router.get('/download/:verificationId', authenticate, generalRateLimiter, ODController.download);
router.get('/me', authenticate, authorize([Role.STUDENT, Role.ADMIN]), generalRateLimiter, ODController.getMy);
router.get(
  '/event/:eventId',
  authenticate,
  authorize([Role.FACULTY, Role.HOD, Role.ADMIN]),
  generalRateLimiter,
  ODController.getByEvent
);
router.get(
  '/event/:eventId/consolidated',
  authenticate,
  authorize([Role.FACULTY, Role.HOD, Role.ADMIN]),
  generalRateLimiter,
  ODController.downloadConsolidated
);
router.post(
  '/revoke/:verificationId',
  authenticate,
  authorize([Role.HOD, Role.ADMIN]),
  writeRateLimiter,
  validate(RevokeODSchema),
  ODController.revoke
);

export default router;
