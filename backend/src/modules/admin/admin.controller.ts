import { Request, Response, NextFunction } from 'express';
import { AdminService } from './admin.service';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { wrapError } from '../../utils/errors';

export const UpdateRoleSchema = z.object({
  body: z.object({
    role: z.enum(['STUDENT', 'FACULTY', 'HOD', 'ADMIN']),
  }),
});

export const CreateUserSchema = z.object({
  body: z.object({
    email: z.string().email('Invalid email address'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    name: z.string().min(2, 'Name must be at least 2 characters'),
    role: z.enum(['STUDENT', 'FACULTY', 'HOD', 'ADMIN']),
    rollNumber: z.string().optional().nullable(),
    department: z.string().optional().nullable(),
    class: z.string().optional().nullable(),
    section: z.string().optional().nullable(),
  }),
});

export class AdminController {
  static async getUsers(req: Request, res: Response, next: NextFunction) {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
      const search = req.query.search as string | undefined;
      const result = await AdminService.getUsers(page, limit, search);
      return res.status(200).json({ status: 'success', data: { users: result.users, total: result.total, page: result.page } });
    } catch (error: any) {
      return next(wrapError(error));
    }
  }

  static async updateRole(req: Request, res: Response, next: NextFunction) {
    try {
      const { role } = req.body;
      const user = await AdminService.updateUserRole(req.params.userId, role as Role, req.user!.id);
      return res.status(200).json({ status: 'success', data: { user } });
    } catch (error: any) {
      return next(wrapError(error));
    }
  }

  static async getAuditLogs(req: Request, res: Response, next: NextFunction) {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
      const result = await AdminService.getAuditLogs(page, limit);
      return res.status(200).json({ status: 'success', data: { auditLogs: result.auditLogs, total: result.total, page: result.page } });
    } catch (error: any) {
      return next(wrapError(error));
    }
  }

  static async getStats(req: Request, res: Response, next: NextFunction) {
    try {
      const stats = await AdminService.getStats();
      return res.status(200).json({ status: 'success', data: { stats } });
    } catch (error: any) {
      return next(wrapError(error));
    }
  }

  static async createUser(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await AdminService.createUser(req.body, req.user!.id);
      return res.status(201).json({ status: 'success', data: { user } });
    } catch (error: any) {
      return next(wrapError(error));
    }
  }

  static async deleteUser(req: Request, res: Response, next: NextFunction) {
    try {
      await AdminService.deleteUser(req.params.userId, req.user!.id);
      return res.status(200).json({ status: 'success', message: 'User account deleted.' });
    } catch (error: any) {
      return next(wrapError(error));
    }
  }

  static async bulkImport(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.file) {
        return res.status(400).json({ status: 'fail', message: 'No CSV file uploaded.' });
      }
      const result = await AdminService.bulkImportUsers(req.file.buffer.toString('utf-8'), req.user!.id);
      return res.status(200).json({ status: 'success', data: result });
    } catch (error: any) {
      return next(wrapError(error));
    }
  }
}
