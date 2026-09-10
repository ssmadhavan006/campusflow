import { Router } from 'express';
import {
  AttendanceController,
  AssignVolunteerSchema,
  ScanAttendanceSchema,
} from './attendance.controller';
import { validate } from '../../middleware/validate.middleware';
import { authenticate, authorize } from '../../middleware/auth.middleware';
import { scanRateLimiter, writeRateLimiter, generalRateLimiter } from '../../middleware/rateLimit.middleware';
import { Role } from '@prisma/client';

const router = Router();

router.post(
  '/scan',
  authenticate,
  authorize([Role.STUDENT, Role.FACULTY, Role.HOD, Role.ADMIN]),
  scanRateLimiter,
  validate(ScanAttendanceSchema),
  AttendanceController.scan
);
router.post(
  '/events/:eventId/volunteers',
  authenticate,
  authorize([Role.STUDENT, Role.FACULTY, Role.HOD, Role.ADMIN]),
  writeRateLimiter,
  validate(AssignVolunteerSchema),
  AttendanceController.assign
);
router.delete(
  '/events/:eventId/volunteers/:userId',
  authenticate,
  authorize([Role.STUDENT, Role.FACULTY, Role.HOD, Role.ADMIN]),
  writeRateLimiter,
  AttendanceController.removeVolunteer
);
router.get(
  '/event/:eventId',
  authenticate,
  authorize([Role.STUDENT, Role.FACULTY, Role.HOD, Role.ADMIN]),
  generalRateLimiter,
  AttendanceController.getStats
);
router.delete(
  '/revoke/:id',
  authenticate,
  authorize([Role.STUDENT, Role.FACULTY, Role.HOD, Role.ADMIN]),
  writeRateLimiter,
  AttendanceController.revoke
);

export default router;
