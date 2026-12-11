import { Router } from 'express';
import {
  EventsController,
  CreateEventSchema,
  UpdateEventSchema,
  ApproveEventSchema,
  ChangeStatusSchema,
  AddCoHostSchema,
  PostAnnouncementSchema,
} from './events.controller';
import { validate } from '../../middleware/validate.middleware';
import { authenticate, authorize } from '../../middleware/auth.middleware';
import { writeRateLimiter, generalRateLimiter } from '../../middleware/rateLimit.middleware';
import { Role } from '@prisma/client';

const router = Router();

// Public feed must precede /:id so Express never matches "public" as an event ID.
router.get('/public', generalRateLimiter, EventsController.getPublic);
router.get('/', authenticate, generalRateLimiter, EventsController.getAll);
router.get('/:id/analytics', authenticate, generalRateLimiter, EventsController.getAnalytics);
router.get('/:id/export/:type', authenticate, generalRateLimiter, EventsController.exportCsv);
router.get('/:id/ics', authenticate, generalRateLimiter, EventsController.exportIcs);
router.get('/:id/announcements', authenticate, generalRateLimiter, EventsController.getAnnouncements);
router.post(
  '/:id/announcements',
  authenticate,
  writeRateLimiter,
  validate(PostAnnouncementSchema),
  EventsController.postAnnouncement
);
router.get('/:id', authenticate, generalRateLimiter, EventsController.getOne);
router.post(
  '/',
  authenticate,
  authorize([Role.FACULTY, Role.HOD, Role.ADMIN]),
  writeRateLimiter,
  validate(CreateEventSchema),
  EventsController.create
);
router.put(
  '/:id',
  authenticate,
  authorize([Role.FACULTY, Role.HOD, Role.ADMIN]),
  writeRateLimiter,
  validate(UpdateEventSchema),
  EventsController.update
);
router.post(
  '/:id/submit',
  authenticate,
  authorize([Role.FACULTY, Role.HOD, Role.ADMIN]),
  writeRateLimiter,
  EventsController.submit
);
router.post(
  '/:id/approve',
  authenticate,
  authorize([Role.HOD, Role.ADMIN]),
  writeRateLimiter,
  validate(ApproveEventSchema),
  EventsController.approve
);
router.post(
  '/:id/co-hosts',
  authenticate,
  authorize([Role.FACULTY, Role.HOD, Role.ADMIN]),
  writeRateLimiter,
  validate(AddCoHostSchema),
  EventsController.addCoHost
);
router.put(
  '/:id/status',
  authenticate,
  authorize([Role.FACULTY, Role.HOD, Role.ADMIN]),
  writeRateLimiter,
  validate(ChangeStatusSchema),
  EventsController.changeStatus
);

router.delete(
  '/:id',
  authenticate,
  authorize([Role.ADMIN]),
  writeRateLimiter,
  EventsController.delete
);

export default router;
