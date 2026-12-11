import { Request, Response } from 'express';
import { UsersService } from './users.service';
import { z } from 'zod';
import { asyncHandler } from '../../utils/errors';
import { parsePagination } from '../../utils/pagination';

export const UpdateProfileSchema = z.object({
  body: z.object({
    name: z.string().min(2).optional(),
    rollNumber: z.string().optional(),
    department: z.string().optional(),
    class: z.string().optional(),
    section: z.string().optional(),
    emailNotificationsEnabled: z.boolean().optional(),
  }),
});

export class UsersController {
  static update = asyncHandler(async (req: Request, res: Response) => {
    const user = await UsersService.updateProfile(req.user!.id, req.body);
    return res.status(200).json({ status: 'success', data: { user } });
  });

  static getNotifications = asyncHandler(async (req: Request, res: Response) => {
    const { page, limit } = parsePagination(req.query, { defaultLimit: 5, maxLimit: 50 });
    const result = await UsersService.getNotifications(req.user!.id, page, limit);
    return res.status(200).json({ status: 'success', data: result });
  });

  static readAllNotifications = asyncHandler(async (req: Request, res: Response) => {
    const result = await UsersService.markAllNotificationsAsRead(req.user!.id);
    return res.status(200).json({ status: 'success', data: result });
  });

  static readNotification = asyncHandler(async (req: Request, res: Response) => {
    const notification = await UsersService.markNotificationAsRead(req.params.id, req.user!.id);
    return res.status(200).json({ status: 'success', data: { notification } });
  });
}
