import { Request, Response } from 'express';
import { AdminService } from './admin.service';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { asyncHandler, BadRequestError } from '../../utils/errors';
import { parsePagination } from '../../utils/pagination';

export const UpdateRoleSchema = z.object({
  body: z.object({
    role: z.nativeEnum(Role),
  }),
});

export const CreateUserSchema = z.object({
  body: z.object({
    email: z.string().email('Invalid email address'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    name: z.string().min(2, 'Name must be at least 2 characters'),
    role: z.nativeEnum(Role),
    rollNumber: z.string().optional().nullable(),
    department: z.string().optional().nullable(),
    class: z.string().optional().nullable(),
    section: z.string().optional().nullable(),
  }),
});

export class AdminController {
  static getUsers = asyncHandler(async (req: Request, res: Response) => {
    const { page, limit } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
    const search = req.query.search as string | undefined;
    const result = await AdminService.getUsers(page, limit, search);
    return res.status(200).json({ status: 'success', data: { users: result.users, total: result.total, page: result.page } });
  });

  static updateRole = asyncHandler(async (req: Request, res: Response) => {
    const user = await AdminService.updateUserRole(req.params.userId, req.body.role, req.user!.id);
    return res.status(200).json({ status: 'success', data: { user } });
  });

  static getAuditLogs = asyncHandler(async (req: Request, res: Response) => {
    const { page, limit } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
    const result = await AdminService.getAuditLogs(page, limit);
    return res.status(200).json({ status: 'success', data: { auditLogs: result.auditLogs, total: result.total, page: result.page } });
  });

  static getStats = asyncHandler(async (_req: Request, res: Response) => {
    const stats = await AdminService.getStats();
    return res.status(200).json({ status: 'success', data: { stats } });
  });

  static createUser = asyncHandler(async (req: Request, res: Response) => {
    const user = await AdminService.createUser(req.body, req.user!.id);
    return res.status(201).json({ status: 'success', data: { user } });
  });

  static deleteUser = asyncHandler(async (req: Request, res: Response) => {
    await AdminService.deleteUser(req.params.userId, req.user!.id);
    return res.status(200).json({ status: 'success', message: 'User account deleted.' });
  });

  static bulkImport = asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) {
      throw new BadRequestError('No CSV file uploaded.');
    }
    const result = await AdminService.bulkImportUsers(req.file.buffer.toString('utf-8'), req.user!.id);
    return res.status(200).json({ status: 'success', data: result });
  });
}
