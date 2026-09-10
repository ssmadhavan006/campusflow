import { Router } from 'express';
import multer from 'multer';
import { AdminController, UpdateRoleSchema, CreateUserSchema } from './admin.controller';
import { validate } from '../../middleware/validate.middleware';
import { authenticate, authorize } from '../../middleware/auth.middleware';
import { writeRateLimiter, generalRateLimiter } from '../../middleware/rateLimit.middleware';
import { Role } from '@prisma/client';

const router = Router();

// CSV import only — kept in memory (never written to disk) and capped well below
// the JSON body's 10mb ceiling since a user-list CSV is tiny text.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

// Secure all admin routes
router.use(authenticate);
router.use(authorize([Role.ADMIN]));

router.get('/users', generalRateLimiter, AdminController.getUsers);
router.post('/users', writeRateLimiter, validate(CreateUserSchema), AdminController.createUser);
router.post('/users/bulk', writeRateLimiter, upload.single('file'), AdminController.bulkImport);
router.delete('/users/:userId', writeRateLimiter, AdminController.deleteUser);
router.put('/users/:userId/role', writeRateLimiter, validate(UpdateRoleSchema), AdminController.updateRole);
router.get('/audit-logs', generalRateLimiter, AdminController.getAuditLogs);
router.get('/stats', generalRateLimiter, AdminController.getStats);

export default router;
