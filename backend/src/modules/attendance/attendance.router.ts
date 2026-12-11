import { Router } from 'express';
import {
  AttendanceController,
  AssignVolunteerSchema,
  ScanAttendanceSchema,
  ManualCheckInSchema,
  ScanBatchSchema,
} from './attendance.controller';
import { validate } from '../../middleware/validate.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import { scanRateLimiter, writeRateLimiter, generalRateLimiter } from '../../middleware/rateLimit.middleware';

const router = Router();

router.get('/my-scannable-events', authenticate, generalRateLimiter, AttendanceController.myScannableEvents);
router.post(
  '/scan',
  authenticate,
  scanRateLimiter,
  validate(ScanAttendanceSchema),
  AttendanceController.scan
);
router.post(
  '/manual',
  authenticate,
  scanRateLimiter,
  validate(ManualCheckInSchema),
  AttendanceController.manual
);
router.post(
  '/scan-batch',
  authenticate,
  scanRateLimiter,
  validate(ScanBatchSchema),
  AttendanceController.scanBatch
);
router.post(
  '/events/:eventId/volunteers',
  authenticate,
  writeRateLimiter,
  validate(AssignVolunteerSchema),
  AttendanceController.assign
);
router.delete(
  '/events/:eventId/volunteers/:userId',
  authenticate,
  writeRateLimiter,
  AttendanceController.removeVolunteer
);
router.get('/event/:eventId', authenticate, generalRateLimiter, AttendanceController.getStats);
router.delete('/revoke/:id', authenticate, writeRateLimiter, AttendanceController.revoke);

export default router;
