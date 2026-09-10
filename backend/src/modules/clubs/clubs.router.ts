import { Router } from 'express';
import {
  ClubsController,
  CreateClubSchema,
  JoinClubSchema,
  UpdateClubSchema,
  UpdateMemberRoleSchema,
} from './clubs.controller';
import { validate } from '../../middleware/validate.middleware';
import { authenticate, authorize } from '../../middleware/auth.middleware';
import { writeRateLimiter, generalRateLimiter } from '../../middleware/rateLimit.middleware';
import { Role } from '@prisma/client';

const router = Router();

router.post(
  '/',
  authenticate,
  authorize([Role.ADMIN, Role.FACULTY, Role.HOD]),
  writeRateLimiter,
  validate(CreateClubSchema),
  ClubsController.create
);
router.get('/', authenticate, generalRateLimiter, ClubsController.getAll);
router.get('/:id', authenticate, generalRateLimiter, ClubsController.getOne);

router.put(
  '/:id',
  authenticate,
  authorize([Role.ADMIN, Role.FACULTY, Role.HOD]),
  writeRateLimiter,
  validate(UpdateClubSchema),
  ClubsController.update
);
router.delete(
  '/:id',
  authenticate,
  authorize([Role.ADMIN, Role.FACULTY, Role.HOD]),
  writeRateLimiter,
  ClubsController.remove
);

// Any authenticated member may leave a club they belong to.
router.delete('/:id/leave', authenticate, writeRateLimiter, ClubsController.leave);

router.post(
  '/:id/join',
  authenticate,
  authorize([Role.ADMIN, Role.FACULTY, Role.HOD, Role.STUDENT]),
  writeRateLimiter,
  validate(JoinClubSchema),
  ClubsController.join
);
router.delete(
  '/:id/members/:userId',
  authenticate,
  authorize([Role.ADMIN, Role.FACULTY, Role.HOD, Role.STUDENT]),
  writeRateLimiter,
  ClubsController.removeMember
);
router.put(
  '/:id/members/:userId',
  authenticate,
  authorize([Role.ADMIN, Role.FACULTY, Role.HOD, Role.STUDENT]),
  writeRateLimiter,
  validate(UpdateMemberRoleSchema),
  ClubsController.updateMemberRole
);

export default router;
