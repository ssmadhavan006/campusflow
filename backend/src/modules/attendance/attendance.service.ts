import { prisma } from '../../config/db';
import { verifyQRToken, isWithinScanWindow, getScanWindowBounds } from '../../utils/qr';
import { logAudit } from '../../utils/audit';
import { EventStatus, Prisma, Role, RegistrationStatus } from '@prisma/client';
import {
  assertCanManageEvent,
  canScanEvent,
  normalizeDepartment,
  resolveTargetUserId,
} from '../../domain/authz';
import { ATTENDANCE_SCANNABLE_STATUSES } from '../events/events.utils';
import { emitToEvent } from '../../realtime/socket';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';

const MAX_BATCH_SYNC_LATE_MS = 48 * 60 * 60 * 1000;
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

export interface BatchScanInput {
  clientScanId: string;
  qrToken: string;
  scannedAt: string;
  deviceId?: string;
}

export interface BatchScanResult {
  clientScanId: string;
  status: 'RECORDED' | 'ALREADY_SCANNED' | 'REJECTED';
  reason?: string;
}

const ATTENDANCE_INCLUDE = {
  volunteer: { select: { name: true } },
  registration: {
    include: {
      student: { select: { name: true, rollNumber: true, department: true } },
    },
  },
} as const;

export class AttendanceService {
  static async getMyScannableEvents(userId: string, role: Role) {
    const where: Prisma.EventWhereInput = {
      status: { in: [...ATTENDANCE_SCANNABLE_STATUSES] },
    };

    if (role !== Role.ADMIN) {
      const user =
        role === Role.HOD
          ? await prisma.user.findUnique({ where: { id: userId }, select: { department: true } })
          : null;
      const hodDept = normalizeDepartment(user?.department);
      where.OR = [
        { organizerId: userId },
        { club: { createdById: userId } },
        { coHosts: { some: { userId } } },
        { volunteers: { some: { userId } } },
        { club: { members: { some: { userId, role: { in: ['LEADER', 'CO_LEADER', 'COORDINATOR', 'FACULTY', 'HOD'] } } } } },
        ...(role === Role.HOD && hodDept
          ? [{ club: { department: { equals: hodDept, mode: 'insensitive' as const } } }]
          : []),
      ];
    }

    return prisma.event.findMany({
      where,
      select: {
        id: true,
        title: true,
        date: true,
        duration: true,
        location: true,
        status: true,
        club: { select: { name: true } },
      },
      orderBy: { date: 'asc' },
      take: 50,
    });
  }

  static async assignVolunteer(
    eventId: string,
    target: { userId?: string; email?: string },
    assignedById: string,
    assignedByRole: Role
  ) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundError('Event not found.');

    await assertCanManageEvent(
      event,
      assignedById,
      assignedByRole,
      'Only the event organizer, co-host, club coordinator, HOD, Faculty, or admin can assign volunteers.'
    );

    const targetUserId = await resolveTargetUserId(target);

    const [volunteerMembership, isCoHostVolunteer] = await Promise.all([
      prisma.clubMember.findUnique({
        where: { clubId_userId: { clubId: event.clubId, userId: targetUserId } },
      }),
      prisma.eventCoHost.findUnique({
        where: { eventId_userId: { eventId, userId: targetUserId } },
      }),
    ]);

    if (!volunteerMembership && event.organizerId !== targetUserId && !isCoHostVolunteer) {
      throw new BadRequestError('Only members of the organizing club or co-hosts can be assigned as volunteers.');
    }

    const volunteer = await prisma.volunteer.upsert({
      where: {
        eventId_userId: { eventId, userId: targetUserId },
      },
      update: {},
      create: {
        eventId,
        userId: targetUserId,
        assignedById,
      },
    });

    await logAudit(assignedById, 'VOLUNTEER_ASSIGN', 'Volunteer', volunteer.id, {
      eventId,
      userId: targetUserId,
    });

    return volunteer;
  }

  static async scanAttendance(
    qrToken: string,
    volunteerId: string,
    volunteerRole: Role,
    deviceId: string | undefined
  ) {
    const decoded = verifyQRToken(qrToken);
    if (!decoded) {
      throw new BadRequestError('Invalid QR Code signature.');
    }

    const { eventId, registrationId } = decoded;

    const registration = await prisma.registration.findUnique({
      where: { id: registrationId },
      include: { event: { include: { club: { select: { department: true } } } }, student: true },
    });

    if (!registration) {
      throw new NotFoundError('Registration record not found.');
    }

    if (registration.eventId !== eventId) {
      throw new BadRequestError('Registration details mismatch.');
    }

    if (registration.status !== RegistrationStatus.ACTIVE) {
      throw new BadRequestError(`Registration is not active. Current status: ${registration.status}`);
    }

    const event = registration.event;

    if (!ATTENDANCE_SCANNABLE_STATUSES.includes(event.status)) {
      throw new BadRequestError(`Cannot record attendance for event with status: ${event.status}`);
    }

    const window = isWithinScanWindow(event.date, event.duration);
    if (!window.ok) {
      throw new BadRequestError(window.reason);
    }

    if (!(await canScanEvent(event, volunteerId, volunteerRole))) {
      throw new ForbiddenError(
        'You are not authorized to scan tickets for this event. Only assigned volunteers, hosts, co-hosts, coordinators, department heads, or admin can scan.'
      );
    }

    const existing = await prisma.attendance.findUnique({
      where: { registrationId },
    });

    if (existing) {
      throw new ConflictError('Duplicate scan! Attendance has already been recorded for this student.');
    }

    const attendance = await prisma.attendance.create({
      data: {
        registrationId,
        eventId,
        volunteerId,
        deviceId,
      },
      include: ATTENDANCE_INCLUDE,
    });

    await logAudit(volunteerId, 'ATTENDANCE_SCAN', 'Attendance', attendance.id, {
      registrationId,
      eventId,
      studentId: registration.studentId,
    });

    emitToEvent(eventId, 'attendance:new', attendance);

    return attendance;
  }

  static async manualCheckIn(
    eventId: string,
    identifier: string,
    volunteerId: string,
    volunteerRole: Role
  ) {
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      include: { club: { select: { department: true } } },
    });
    if (!event) throw new NotFoundError('Event not found.');

    if (!ATTENDANCE_SCANNABLE_STATUSES.includes(event.status)) {
      throw new BadRequestError(`Cannot record attendance for event with status: ${event.status}`);
    }

    const window = isWithinScanWindow(event.date, event.duration);
    if (!window.ok) {
      throw new BadRequestError(window.reason);
    }

    if (!(await canScanEvent(event, volunteerId, volunteerRole))) {
      throw new ForbiddenError('You are not authorized to check in attendees for this event.');
    }

    const trimmed = identifier.trim();
    const registration = await prisma.registration.findFirst({
      where: {
        eventId,
        status: RegistrationStatus.ACTIVE,
        student: {
          OR: [
            { email: { equals: trimmed.toLowerCase(), mode: 'insensitive' } },
            { rollNumber: { equals: trimmed, mode: 'insensitive' } },
          ],
        },
      },
      include: { student: true },
    });

    if (!registration) {
      throw new NotFoundError('No active registration matches that roll number or email.');
    }

    const existing = await prisma.attendance.findUnique({
      where: { registrationId: registration.id },
    });
    if (existing) {
      throw new ConflictError('Attendance has already been recorded for this student.');
    }

    const attendance = await prisma.attendance.create({
      data: {
        registrationId: registration.id,
        eventId,
        volunteerId,
        deviceId: 'manual-lookup',
      },
      include: ATTENDANCE_INCLUDE,
    });

    await logAudit(volunteerId, 'ATTENDANCE_MANUAL_CHECKIN', 'Attendance', attendance.id, {
      registrationId: registration.id,
      eventId,
      studentId: registration.studentId,
    });

    emitToEvent(eventId, 'attendance:new', attendance);
    return attendance;
  }

  static async scanBatch(
    eventId: string,
    scans: BatchScanInput[],
    volunteerId: string,
    volunteerRole: Role,
    now: Date = new Date()
  ): Promise<BatchScanResult[]> {
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      include: { club: { select: { department: true } } },
    });
    if (!event) throw new NotFoundError('Event not found.');

    if (!(await canScanEvent(event, volunteerId, volunteerRole))) {
      throw new ForbiddenError('You are not authorized to scan tickets for this event.');
    }

    if (
      event.status === EventStatus.ATTENDANCE_VERIFIED ||
      event.status === EventStatus.OD_GENERATED
    ) {
      throw new BadRequestError('Attendance is already locked for OD processing.');
    }

    if (!ATTENDANCE_SCANNABLE_STATUSES.includes(event.status)) {
      throw new BadRequestError(`Cannot sync attendance for event with status: ${event.status}`);
    }

    const { closesAt } = getScanWindowBounds(event.date, event.duration);
    if (now.getTime() > closesAt.getTime() + MAX_BATCH_SYNC_LATE_MS) {
      throw new BadRequestError('Offline sync window has expired for this event.');
    }

    const results: BatchScanResult[] = [];

    for (const item of scans) {
      const scannedAtDate = new Date(item.scannedAt);
      if (isNaN(scannedAtDate.getTime()) || scannedAtDate.getTime() > now.getTime() + MAX_CLOCK_SKEW_MS) {
        results.push({ clientScanId: item.clientScanId, status: 'REJECTED', reason: 'Invalid scan timestamp.' });
        continue;
      }

      const window = isWithinScanWindow(event.date, event.duration, scannedAtDate);
      if (!window.ok) {
        results.push({ clientScanId: item.clientScanId, status: 'REJECTED', reason: window.reason });
        continue;
      }

      const decoded = verifyQRToken(item.qrToken);
      if (!decoded || decoded.eventId !== eventId) {
        results.push({ clientScanId: item.clientScanId, status: 'REJECTED', reason: 'Invalid QR Code for this event.' });
        continue;
      }

      const revoked = await prisma.revokedAttendance.findFirst({
        where: {
          OR: [{ registrationId: decoded.registrationId }, { clientScanId: item.clientScanId }],
        },
      });
      if (revoked) {
        results.push({
          clientScanId: item.clientScanId,
          status: 'REJECTED',
          reason: 'Check-in was revoked by an organizer.',
        });
        continue;
      }

      const existing = await prisma.attendance.findFirst({
        where: {
          OR: [{ registrationId: decoded.registrationId }, { clientScanId: item.clientScanId }],
        },
      });
      if (existing) {
        results.push({ clientScanId: item.clientScanId, status: 'ALREADY_SCANNED' });
        continue;
      }

      const registration = await prisma.registration.findUnique({
        where: { id: decoded.registrationId },
      });
      if (!registration || registration.eventId !== eventId || registration.status !== RegistrationStatus.ACTIVE) {
        results.push({
          clientScanId: item.clientScanId,
          status: 'REJECTED',
          reason: 'Registration is missing or not active.',
        });
        continue;
      }

      const attendance = await prisma.attendance.create({
        data: {
          registrationId: decoded.registrationId,
          eventId,
          volunteerId,
          deviceId: item.deviceId,
          clientScanId: item.clientScanId,
          scannedAt: scannedAtDate,
        },
        include: ATTENDANCE_INCLUDE,
      });

      await logAudit(volunteerId, 'ATTENDANCE_SCAN_BATCH', 'Attendance', attendance.id, {
        registrationId: decoded.registrationId,
        eventId,
        clientScanId: item.clientScanId,
      });

      emitToEvent(eventId, 'attendance:new', attendance);
      results.push({ clientScanId: item.clientScanId, status: 'RECORDED' });
    }

    return results;
  }

  static async getAttendanceStats(eventId: string, userId: string, role: Role) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundError('Event not found.');

    await assertCanManageEvent(event, userId, role, 'Not authorized to view attendance logs.');

    return prisma.attendance.findMany({
      where: { eventId },
      include: {
        volunteer: { select: { name: true, email: true } },
        registration: {
          include: {
            student: { select: { id: true, name: true, rollNumber: true, department: true, email: true } },
          },
        },
      },
      orderBy: { scannedAt: 'desc' },
    });
  }

  static async revokeAttendance(attendanceId: string, userId: string, role: Role) {
    const attendance = await prisma.attendance.findUnique({
      where: { id: attendanceId },
      include: { event: true },
    });
    if (!attendance) throw new NotFoundError('Attendance record not found.');

    await assertCanManageEvent(
      attendance.event,
      userId,
      role,
      'Not authorized to revoke attendance for this event.'
    );

    await prisma.$transaction(async (tx) => {
      await tx.attendance.delete({ where: { id: attendanceId } });
      await tx.revokedAttendance.upsert({
        where: { registrationId: attendance.registrationId },
        create: {
          registrationId: attendance.registrationId,
          eventId: attendance.eventId,
          clientScanId: attendance.clientScanId,
        },
        update: {
          clientScanId: attendance.clientScanId,
          revokedAt: new Date(),
        },
      });
    });

    await logAudit(userId, 'ATTENDANCE_REVOKE', 'Attendance', attendanceId, {
      eventId: attendance.eventId,
      registrationId: attendance.registrationId,
    });
  }

  static async removeVolunteer(eventId: string, targetUserId: string, requesterId: string, role: Role) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundError('Event not found.');

    await assertCanManageEvent(event, requesterId, role, 'Not authorized to remove volunteers for this event.');

    const volunteer = await prisma.volunteer.findUnique({
      where: { eventId_userId: { eventId, userId: targetUserId } },
    });
    if (!volunteer) throw new NotFoundError('Volunteer assignment not found.');

    await prisma.volunteer.delete({ where: { id: volunteer.id } });

    await logAudit(requesterId, 'VOLUNTEER_REMOVE', 'Volunteer', volunteer.id, {
      eventId,
      userId: targetUserId,
    });
  }
}
