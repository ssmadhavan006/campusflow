import { prisma } from '../../config/db';
import { Prisma, Role, RegistrationStatus, EventStatus } from '@prisma/client';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { logAudit } from '../../utils/audit';
import { createUserAccount } from '../../domain/users';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';

const VALID_ROLES = Object.values(Role);

const CsvUserRowSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().min(2, 'Name must be at least 2 characters'),
});

export class AdminService {
  static async getUsers(page: number = 1, limit: number = 50, search?: string) {
    const skip = (page - 1) * limit;
    const where: Prisma.UserWhereInput = search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {};

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          name: true,
          rollNumber: true,
          department: true,
          role: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.user.count({ where }),
    ]);
    return { users, total, page };
  }

  static async updateUserRole(userId: string, newRole: Role, adminId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError('User not found.');

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { role: newRole },
      select: { id: true, email: true, name: true, role: true },
    });

    await logAudit(adminId, 'ADMIN_UPDATE_USER_ROLE', 'User', userId, { oldRole: user.role, newRole });

    return updated;
  }

  static async getAuditLogs(page: number = 1, limit: number = 50) {
    const skip = (page - 1) * limit;
    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
        },
        orderBy: { timestamp: 'desc' },
        skip,
        take: limit,
      }),
      prisma.auditLog.count(),
    ]);
    return { auditLogs: logs, total, page };
  }

  static async getStats() {
    const [userGroups, eventGroups, regGroups, scans, auditLogs] = await Promise.all([
      prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
      prisma.event.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.registration.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.attendance.count(),
      prisma.auditLog.count(),
    ]);

    const sumCounts = <K extends string>(groups: ({ _count: { _all: number } } & Record<K, string>)[], key: K) => {
      const map = new Map<string, number>();
      let total = 0;
      for (const g of groups) {
        map.set(g[key], g._count._all);
        total += g._count._all;
      }
      return { map, total };
    };

    const u = sumCounts(userGroups, 'role');
    const e = sumCounts(eventGroups, 'status');
    const r = sumCounts(regGroups, 'status');

    return {
      users: {
        total: u.total,
        students: u.map.get(Role.STUDENT) ?? 0,
        faculty: u.map.get(Role.FACULTY) ?? 0,
        hods: u.map.get(Role.HOD) ?? 0,
        admins: u.map.get(Role.ADMIN) ?? 0,
      },
      events: {
        total: e.total,
        approved: e.map.get(EventStatus.APPROVED) ?? 0,
        ongoing: e.map.get(EventStatus.ONGOING) ?? 0,
        completed: e.map.get(EventStatus.COMPLETED) ?? 0,
        pending: e.map.get(EventStatus.PENDING_APPROVAL) ?? 0,
      },
      registrations: {
        total: r.total,
        active: r.map.get(RegistrationStatus.ACTIVE) ?? 0,
        pending: r.map.get(RegistrationStatus.PENDING) ?? 0,
        waitlisted: r.map.get(RegistrationStatus.WAITLISTED) ?? 0,
        cancelled: r.map.get(RegistrationStatus.CANCELLED) ?? 0,
      },
      attendance: { scans },
      auditLogs,
    };
  }

  static async createUser(
    data: {
      email: string;
      password: string;
      name: string;
      role: Role;
      rollNumber?: string | null;
      department?: string | null;
      class?: string | null;
      section?: string | null;
    },
    adminId: string
  ) {
    const user = await createUserAccount(
      { ...data, isVerified: true },
      {
        id: true,
        email: true,
        name: true,
        role: true,
        rollNumber: true,
        department: true,
        class: true,
        section: true,
        createdAt: true,
      }
    );

    await logAudit(adminId, 'ADMIN_CREATE_USER', 'User', user.id, { role: user.role });

    return user;
  }

  static async deleteUser(userId: string, adminId: string) {
    if (userId === adminId) {
      throw new ForbiddenError('You cannot delete your own admin account.');
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError('User not found.');

    try {
      await prisma.user.delete({ where: { id: userId } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
        throw new ConflictError(
          'Cannot delete this user: they have associated events, clubs, or OD letters that must be reassigned first.'
        );
      }
      throw err;
    }

    await logAudit(adminId, 'ADMIN_DELETE_USER', 'User', userId, { email: user.email, role: user.role });
  }

  static async bulkImportUsers(csvContent: string, adminId: string) {
    let records: Record<string, string>[];
    try {
      records = parse(csvContent, { columns: true, skip_empty_lines: true, trim: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid CSV';
      throw new BadRequestError(`Failed to parse CSV: ${msg}`);
    }

    let createdCount = 0;
    const errors: { row: number; message: string }[] = [];

    for (let i = 0; i < records.length; i++) {
      const row = records[i];
      try {
        const parsedRow = CsvUserRowSchema.safeParse({
          email: row.email || '',
          password: row.password || '',
          name: row.name || '',
        });
        if (!parsedRow.success) {
          throw new Error(parsedRow.error.errors.map((e) => e.message).join('; '));
        }
        const role = (row.role || 'STUDENT').toUpperCase() as Role;
        if (!VALID_ROLES.includes(role)) {
          throw new Error(`Invalid role "${row.role}". Must be one of: ${VALID_ROLES.join(', ')}.`);
        }

        await this.createUser(
          {
            email: parsedRow.data.email,
            password: parsedRow.data.password,
            name: parsedRow.data.name,
            role,
            rollNumber: row.rollNumber || null,
            department: row.department || null,
            class: row.class || null,
            section: row.section || null,
          },
          adminId
        );
        createdCount++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unknown error';
        // +2 accounts for the CSV header row and 1-based row numbering.
        errors.push({ row: i + 2, message: msg });
      }
    }

    await logAudit(adminId, 'ADMIN_BULK_IMPORT_USERS', 'User', null, { createdCount, errorCount: errors.length });

    return { createdCount, errorCount: errors.length, errors };
  }
}
