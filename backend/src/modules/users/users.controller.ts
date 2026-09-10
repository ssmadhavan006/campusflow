import { Request, Response, NextFunction } from 'express';
import { UsersService } from './users.service';
import { z } from 'zod';
import { wrapError } from '../../utils/errors';

export const UpdateProfileSchema = z.object({
  body: z.object({
    name: z.string().min(2).optional(),
    rollNumber: z.string().optional(),
    department: z.string().optional(),
    class: z.string().optional(),
    section: z.string().optional(),
  }),
});

export class UsersController {
  static async update(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await UsersService.updateProfile(req.user!.id, req.body);
      return res.status(200).json({ status: 'success', data: { user } });
    } catch (error: any) {
      return next(wrapError(error));
    }
  }

  static async getNotifications(req: Request, res: Response, next: NextFunction) {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 5;
      const result = await UsersService.getNotifications(
        req.user!.id,
        Number.isNaN(page) ? 1 : page,
        Number.isNaN(limit) ? 5 : limit
      );
      return res.status(200).json({ status: 'success', data: result });
    } catch (error: any) {
      return next(error);
    }
  }

  static async readAllNotifications(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await UsersService.markAllNotificationsAsRead(req.user!.id);
      return res.status(200).json({ status: 'success', data: result });
    } catch (error: any) {
      return next(wrapError(error));
    }
  }

  static async readNotification(req: Request, res: Response, next: NextFunction) {
    try {
      const notification = await UsersService.markNotificationAsRead(req.params.id, req.user!.id);
      return res.status(200).json({ status: 'success', data: { notification } });
    } catch (error: any) {
      return next(wrapError(error));
    }
  }
}
