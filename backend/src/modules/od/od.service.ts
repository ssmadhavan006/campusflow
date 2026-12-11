import { prisma } from '../../config/db';
import { EventStatus, Role } from '@prisma/client';
import crypto from 'crypto';
import { env } from '../../config/env';
import { generateODPDFBuffer, generateConsolidatedODPDFBuffer, renderVerificationQR } from '../../utils/pdf';
import { notifyUser } from '../../utils/notify';
import { logAudit } from '../../utils/audit';
import { assertCanManageODs } from '../../domain/authz';
import { OD_APPROVABLE_STATUSES } from '../events/events.utils';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors';

interface ActingUser {
  id: string;
  name: string;
  role: Role;
}

export function computeAcademicTerm(date: Date): string {
  const year = date.getUTCFullYear();
  return date.getUTCMonth() <= 5 ? `${year}-EVEN` : `${year}-ODD`;
}

export function deriveDeptCode(studentDept?: string | null, clubDept?: string | null): string {
  const raw = (studentDept || clubDept || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return raw.slice(0, 8) || 'GEN';
}

function sanitizeRevocationReason(reason: string): string {
  return Array.from(reason)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('')
    .trim()
    .slice(0, 200);
}

export class ODService {
  private static verificationUrl(verificationId: string) {
    return `${env.FRONTEND_URL.replace(/\/$/, '')}/verify/${verificationId}`;
  }

  static async approveEventAndGenerateODs(eventId: string, faculty: ActingUser) {
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      include: { club: { select: { department: true } } },
    });
    if (!event) throw new NotFoundError('Event not found.');

    await assertCanManageODs(event, faculty.id, faculty.role);

    if (!OD_APPROVABLE_STATUSES.includes(event.status)) {
      throw new BadRequestError(`Cannot approve OD generation for event in status: ${event.status}`);
    }

    await logAudit(faculty.id, 'OD_APPROVE_EVENT', 'Event', eventId);

    if (env.DISABLE_AUTO_OD_GENERATION) {
      const updatedEvent = await prisma.event.update({
        where: { id: eventId },
        data: { status: EventStatus.OD_GENERATED },
      });
      await logAudit(faculty.id, 'OD_GENERATION_SKIPPED_GLOBAL_DISABLE', 'Event', eventId);
      return {
        message: 'Event attendance approved. Automatic OD generation is disabled globally by college policy.',
        event: updatedEvent,
      };
    }

    const attendanceLogs = await prisma.attendance.findMany({
      where: { eventId },
      include: {
        registration: { include: { student: true, odLetter: true } },
      },
    });

    const academicTerm = computeAcademicTerm(event.date);
    const year = event.date.getUTCFullYear();
    const pendingLogs = attendanceLogs.filter((l) => !l.registration.odLetter);

    const { updatedEvent, issued } = await prisma.$transaction(async (tx) => {
      const created: { studentId: string; verificationId: string }[] = [];

      for (const log of pendingLogs) {
        const student = log.registration.student;
        const verificationId = crypto.randomBytes(8).toString('hex').toUpperCase();
        const [{ seq }] = await tx.$queryRaw<[{ seq: bigint }]>`
          SELECT nextval('od_reference_seq') AS seq
        `;
        const deptCode = deriveDeptCode(student.department, event.club.department);
        const referenceNumber = `OD/${year}/${deptCode}/${String(seq).padStart(4, '0')}`;

        await tx.oDLetter.create({
          data: {
            registrationId: log.registrationId,
            studentId: student.id,
            eventId,
            facultyId: faculty.id,
            verificationId,
            referenceNumber,
            academicTerm,
          },
        });
        created.push({ studentId: student.id, verificationId });
      }

      const nextEvent = await tx.event.update({
        where: { id: eventId },
        data: { status: EventStatus.OD_GENERATED },
      });

      return { updatedEvent: nextEvent, issued: created };
    });

    await Promise.all(
      issued.map(({ studentId, verificationId }) =>
        notifyUser(
          studentId,
          'On-Duty letter available',
          `Your OD letter for "${event.title}" has been approved and is ready to download. Verification ID: ${verificationId}.`,
          { email: true }
        ).catch((err) => console.error(`[OD_NOTIFY_ERROR] Failed for student ${studentId}:`, err))
      )
    );

    await logAudit(faculty.id, 'OD_BATCH_GENERATE', 'Event', eventId, {
      count: issued.length,
    });

    return {
      message: `Successfully approved event and issued ${issued.length} OD letter(s).`,
      event: updatedEvent,
      generatedCount: issued.length,
      failedCount: 0,
      failedStudentIds: [],
    };
  }

  /**
   * Public unauthenticated lookup by verification ID printed on a certificate.
   * Deliberately omits emails, IDs, and roll numbers.
   */
  static async verifyODLetter(verificationId: string) {
    const odLetter = await prisma.oDLetter.findUnique({
      where: { verificationId },
      include: {
        student: { select: { name: true, department: true } },
        faculty: { select: { name: true } },
        registration: {
          include: {
            event: { select: { title: true, date: true, duration: true, location: true } },
            attendance: { select: { scannedAt: true } },
          },
        },
      },
    });

    if (!odLetter) {
      return { found: false as const };
    }

    return {
      found: true as const,
      valid: !odLetter.revoked,
      revoked: odLetter.revoked,
      verificationId: odLetter.verificationId,
      referenceNumber: odLetter.referenceNumber,
      academicTerm: odLetter.academicTerm,
      revocationReason: odLetter.revocationReason,
      revokedAt: odLetter.revokedAt,
      studentName: odLetter.student.name,
      department: odLetter.student.department,
      eventTitle: odLetter.registration.event.title,
      eventDate: odLetter.registration.event.date,
      eventDuration: odLetter.registration.event.duration,
      eventLocation: odLetter.registration.event.location,
      approvedBy: odLetter.faculty.name,
      approvedAt: odLetter.approvalTimestamp,
      checkedInAt: odLetter.registration.attendance?.scannedAt ?? null,
    };
  }

  static async renderODLetterPdf(verificationId: string, userId: string, role: Role): Promise<Buffer> {
    const odLetter = await prisma.oDLetter.findUnique({
      where: { verificationId },
      include: {
        student: { select: { name: true, rollNumber: true, department: true } },
        faculty: { select: { name: true } },
        registration: {
          include: {
            event: { include: { club: { select: { department: true } } } },
          },
        },
      },
    });

    if (!odLetter) {
      throw new NotFoundError('OD Letter not found.');
    }

    if (odLetter.revoked) {
      throw new BadRequestError('This OD Letter has been revoked and is no longer valid.');
    }

    if (role === Role.STUDENT) {
      if (odLetter.studentId !== userId) {
        throw new ForbiddenError('Not authorized to access this OD Letter.');
      }
    } else {
      await assertCanManageODs(
        odLetter.registration.event,
        userId,
        role,
        'Not authorized to access this OD Letter.'
      );
    }

    const verificationUrl = this.verificationUrl(odLetter.verificationId);
    return generateODPDFBuffer({
      studentName: odLetter.student.name,
      rollNumber: odLetter.student.rollNumber || 'N/A',
      department: odLetter.student.department || 'N/A',
      eventName: odLetter.registration.event.title,
      eventDate: odLetter.registration.event.date.toLocaleDateString(),
      eventDuration: odLetter.registration.event.duration.toString(),
      facultyName: odLetter.faculty.name,
      approvalTimestamp: odLetter.approvalTimestamp.toLocaleString(),
      verificationId: odLetter.verificationId,
      referenceNumber: odLetter.referenceNumber ?? undefined,
      academicTerm: odLetter.academicTerm ?? undefined,
      verificationUrl,
      verificationQrDataUrl: await renderVerificationQR(verificationUrl),
    });
  }

  static async getMyODs(studentId: string, page: number = 1, limit: number = 10) {
    const skip = (page - 1) * limit;
    const [odLetters, total] = await Promise.all([
      prisma.oDLetter.findMany({
        where: { studentId },
        include: {
          registration: {
            include: {
              event: {
                include: {
                  club: { select: { name: true } },
                },
              },
            },
          },
        },
        orderBy: { approvalTimestamp: 'desc' },
        skip,
        take: limit,
      }),
      prisma.oDLetter.count({ where: { studentId } }),
    ]);
    return { odLetters, total, page };
  }

  static async getEventODs(eventId: string, userId: string, role: Role) {
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      include: { club: { select: { department: true } } },
    });
    if (!event) throw new NotFoundError('Event not found.');

    await assertCanManageODs(event, userId, role, 'Not authorized to view ODs for this event.');

    return prisma.oDLetter.findMany({
      where: { eventId },
      include: {
        student: { select: { id: true, name: true, rollNumber: true, department: true } },
        faculty: { select: { name: true } },
      },
    });
  }

  static async getConsolidatedODPDF(eventId: string, userId: string, role: Role): Promise<Buffer> {
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      include: {
        organizer: { select: { id: true, name: true } },
        club: { select: { name: true, department: true } },
        approvals: {
          where: { approved: true },
          orderBy: { timestamp: 'desc' },
          take: 1,
          include: { coordinator: { select: { name: true } } },
        },
      },
    });

    if (!event) throw new NotFoundError('Event not found.');

    await assertCanManageODs(event, userId, role, 'Not authorized to download OD letters for this event.');

    if (event.status !== EventStatus.OD_GENERATED) {
      throw new BadRequestError('Consolidated OD letter is only available after HOD approval.');
    }

    const attendees = await prisma.attendance.findMany({
      where: { eventId },
      include: {
        registration: {
          include: {
            student: {
              select: { name: true, rollNumber: true, class: true, section: true },
            },
          },
        },
      },
      orderBy: { registration: { student: { name: 'asc' } } },
    });

    const students = attendees.map((att) => ({
      name: att.registration.student.name,
      rollNumber: att.registration.student.rollNumber || 'N/A',
      class: att.registration.student.class || 'N/A',
      section: att.registration.student.section || 'N/A',
    }));

    const hodName = event.approvals[0]?.coordinator.name || 'Head of Department';

    return generateConsolidatedODPDFBuffer({
      eventName: event.title,
      eventDate: event.date.toLocaleDateString(),
      eventDuration: event.duration.toString(),
      hostName: event.organizer.name,
      hodName,
      departmentName: event.club.name,
      students,
    });
  }

  static async revokeOD(verificationId: string, userId: string, role: Role, reason: string) {
    const odLetter = await prisma.oDLetter.findUnique({
      where: { verificationId },
      include: {
        registration: {
          include: { event: { include: { club: { select: { department: true } } } } },
        },
      },
    });
    if (!odLetter) throw new NotFoundError('OD Letter not found.');

    const event = odLetter.registration.event;
    await assertCanManageODs(event, userId, role, 'Not authorized to revoke this OD Letter.');

    if (odLetter.revoked) throw new BadRequestError('This OD Letter is already revoked.');

    const cleanReason = sanitizeRevocationReason(reason);
    if (cleanReason.length < 3) {
      throw new BadRequestError('Revocation reason must be at least 3 characters.');
    }

    const updated = await prisma.oDLetter.update({
      where: { id: odLetter.id },
      data: {
        revoked: true,
        revocationReason: cleanReason,
        revokedAt: new Date(),
      },
    });

    await logAudit(userId, 'OD_REVOKE', 'ODLetter', odLetter.id, {
      eventId: event.id,
      reason: cleanReason,
    });

    await notifyUser(
      odLetter.studentId,
      'On-Duty letter revoked',
      `Your OD letter for "${event.title}" (verification ID ${verificationId}) has been revoked. Reason: ${cleanReason}`,
      { email: true }
    );

    return updated;
  }
}
