import { prisma } from '../../config/db';
import { Role, RegistrationStatus, EventStatus } from '@prisma/client';
import bcrypt from 'bcrypt';
import { parse } from 'csv-parse/sync';
import { logAudit } from '../../utils/audit';

const VALID_ROLES: Role[] = [Role.STUDENT, Role.FACULTY, Role.HOD, Role.ADMIN];

export class AdminService {
  static async getUsers(page: number = 1, limit: number = 50, search?: string) {
    const skip = (page - 1) * limit;
    const where: any = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }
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
    if (!user) throw new Error('User not found.');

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
    const [
      totalUsers, students, faculty, hods, admins,
      totalEvents, approved, ongoing, completed, pendingApproval,
      totalRegs, active, pendingRegs, waitlisted, cancelled,
      scans,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: Role.STUDENT } }),
      prisma.user.count({ where: { role: Role.FACULTY } }),
      prisma.user.count({ where: { role: Role.HOD } }),
      prisma.user.count({ where: { role: Role.ADMIN } }),
      prisma.event.count(),
      prisma.event.count({ where: { status: EventStatus.APPROVED } }),
      prisma.event.count({ where: { status: EventStatus.ONGOING } }),
      prisma.event.count({ where: { status: EventStatus.COMPLETED } }),
      prisma.event.count({ where: { status: EventStatus.PENDING_APPROVAL } }),
      prisma.registration.count(),
      prisma.registration.count({ where: { status: RegistrationStatus.ACTIVE } }),
      prisma.registration.count({ where: { status: RegistrationStatus.PENDING } }),
      prisma.registration.count({ where: { status: RegistrationStatus.WAITLISTED } }),
      prisma.registration.count({ where: { status: RegistrationStatus.CANCELLED } }),
      prisma.attendance.count(),
    ]);

    return {
      users: { total: totalUsers, students, faculty, hods, admins },
      events: { total: totalEvents, approved, ongoing, completed, pending: pendingApproval },
      registrations: { total: totalRegs, active, pending: pendingRegs, waitlisted, cancelled },
      attendance: { scans },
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
    const email = data.email.toLowerCase();
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { email },
          ...(data.rollNumber ? [{ rollNumber: data.rollNumber }] : []),
        ],
      },
    });
    if (existingUser) throw new Error('User with this email or roll number already exists.');

    const passwordHash = await bcrypt.hash(data.password, 10);

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        name: data.name,
        role: data.role,
        rollNumber: data.rollNumber || null,
        department: data.department || null,
        class: data.class || null,
        section: data.section || null,
        isVerified: true,
      },
      select: { id: true, email: true, name: true, role: true, rollNumber: true, department: true, class: true, section: true, createdAt: true },
    });

    await logAudit(adminId, 'ADMIN_CREATE_USER', 'User', user.id, { role: user.role });

    return user;
  }

  static async deleteUser(userId: string, adminId: string) {
    if (userId === adminId) throw new Error('You cannot delete your own admin account.');

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new Error('User not found.');

    try {
      await prisma.user.delete({ where: { id: userId } });
    } catch (err: any) {
      if (err.code === 'P2003') {
        throw new Error('Cannot delete this user: they have associated events, clubs, or OD letters that must be reassigned first.');
      }
      throw err;
    }

    await logAudit(adminId, 'ADMIN_DELETE_USER', 'User', userId, { email: user.email, role: user.role });
  }

  static async bulkImportUsers(csvContent: string, adminId: string) {
    let records: Record<string, string>[];
    try {
      records = parse(csvContent, { columns: true, skip_empty_lines: true, trim: true });
    } catch (err: any) {
      throw new Error(`Failed to parse CSV: ${err.message}`);
    }

    let createdCount = 0;
    const errors: { row: number; message: string }[] = [];

    for (let i = 0; i < records.length; i++) {
      const row = records[i];
      try {
        if (!row.email || !row.password || !row.name) {
          throw new Error('Missing required field: name, email, and password are required.');
        }
        const role = (row.role || 'STUDENT').toUpperCase() as Role;
        if (!VALID_ROLES.includes(role)) {
          throw new Error(`Invalid role "${row.role}". Must be one of: ${VALID_ROLES.join(', ')}.`);
        }

        await this.createUser(
          {
            email: row.email,
            password: row.password,
            name: row.name,
            role,
            rollNumber: row.rollNumber || null,
            department: row.department || null,
            class: row.class || null,
            section: row.section || null,
          },
          adminId
        );
        createdCount++;
      } catch (err: any) {
        // +2: 1 for the header row, 1 to convert the 0-based index to a 1-based row number.
        errors.push({ row: i + 2, message: err.message });
      }
    }

    await logAudit(adminId, 'ADMIN_BULK_IMPORT_USERS', 'User', null, { createdCount, errorCount: errors.length });

    return { createdCount, errorCount: errors.length, errors };
  }
}
