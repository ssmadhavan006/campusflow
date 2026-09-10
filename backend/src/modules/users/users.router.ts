import { Router } from 'express';
import { UsersController, UpdateProfileSchema } from './users.controller';
import { validate } from '../../middleware/validate.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import { writeRateLimiter, generalRateLimiter } from '../../middleware/rateLimit.middleware';

const router = Router();

router.use(authenticate);

router.put('/profile', writeRateLimiter, validate(UpdateProfileSchema), UsersController.update);
router.get('/notifications', generalRateLimiter, UsersController.getNotifications);
// Registered before the ':id' route so 'read-all' is never captured as an id.
router.put('/notifications/read-all', writeRateLimiter, UsersController.readAllNotifications);
router.put('/notifications/:id/read', writeRateLimiter, UsersController.readNotification);

export default router;
