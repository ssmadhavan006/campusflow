import { prisma } from '../../config/db';
import { EventStatus, Role } from '@prisma/client';
import crypto from 'crypto';
import path from 'path';
import { env } from '../../config/env';
import { generateODPDFBuffer, generateConsolidatedODPDFBuffer, renderVerificationQR } from '../../utils/pdf';
import { notifyUser } from '../../utils/notify';
import { storageService } from '../../utils/storage';
import { logAudit } from '../../utils/audit';
import { getEventManagementContext } from '../../utils/eventAuthz';

export class ODService {
  /** Public URL printed on (and encoded into the QR on) every OD certificate. */
  private static verificationUrl(verificationId: string) {
    return `${env.FRONTEND_URL.replace(/\/$/, '')}/verify/${verificationId}`;
  }

  static async approveEventAndGenerateODs(eventId: string, facultyId: string) {
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      include: { organizer: true },
    });

    if (!event) throw new Error('Event not found.');

    if (
      event.status !== EventStatus.ATTENDANCE_VERIFIED &&
      event.status !== EventStatus.COMPLETED &&
      event.status !== EventStatus.OD_GENERATED
    ) {
      throw new Error(`Cannot approve OD generation for event in status: ${event.status}`);
    }

    const faculty = await prisma.user.findUnique({ where: { id: facultyId } });
    if (!faculty) throw new Error('Faculty coordinator not found.');

    await logAudit(facultyId, 'OD_APPROVE_EVENT', 'Event', eventId);

    if (env.DISABLE_AUTO_OD_GENERATION) {
      const updatedEvent = await prisma.event.update({
        where: { id: eventId },
        data: { status: EventStatus.OD_GENERATED },
      });
      await logAudit(facultyId, 'OD_GENERATION_SKIPPED_GLOBAL_DISABLE', 'Event', eventId);
      return {
        message: 'Event attendance approved. Automatic OD generation is disabled globally by college policy.',
        event: updatedEvent,
      };
    }

    const attendanceLogs = await prisma.attendance.findMany({
      where: { eventId },
      include: {
        registration: {
          include: {
            student: true,
          },
        },
      },
    });

    let generatedCount = 0;
    const failedStudentIds: string[] = [];

    for (const log of attendanceLogs) {
      const student = log.registration.student;
      const registrationId = log.registrationId;

      const existing = await prisma.oDLetter.findUnique({ where: { registrationId } });
      if (existing) continue;

      const verificationId = crypto.randomBytes(8).toString('hex').toUpperCase();

      const verificationUrl = this.verificationUrl(verificationId);
      const odData = {
        studentName: student.name,
        rollNumber: student.rollNumber || 'N/A',
        department: student.department || 'N/A',
        eventName: event.title,
        eventDate: event.date.toLocaleDateString(),
        eventDuration: event.duration.toString(),
        facultyName: faculty.name,
        approvalTimestamp: new Date().toLocaleString(),
        verificationId,
        verificationUrl,
        verificationQrDataUrl: await renderVerificationQR(verificationUrl),
      };

      try {
        const pdfBuffer = await generateODPDFBuffer(odData);
        const fileName = `od_letters/${verificationId}.pdf`;
        await storageService.saveFile(fileName, pdfBuffer);

        await prisma.oDLetter.create({
          data: {
            registrationId,
            studentId: student.id,
            eventId,
            facultyId,
            filePath: fileName,
            verificationId,
          },
        });

        await notifyUser(
          student.id,
          'On-Duty letter available',
          `Your OD letter for "${event.title}" has been approved and is ready to download. Verification ID: ${verificationId}.`,
          { email: true }
        );

        generatedCount++;
      } catch (err) {
        console.error(`[OD_GEN_ERROR] Failed to generate OD for student ${student.id}:`, err);
        failedStudentIds.push(student.id);
      }
    }

    const updatedEvent = await prisma.event.update({
      where: { id: eventId },
      data: { status: EventStatus.OD_GENERATED },
    });

    await logAudit(facultyId, 'OD_BATCH_GENERATE', 'Event', eventId, { count: generatedCount, failed: failedStudentIds.length });

    const message = failedStudentIds.length > 0
      ? `Successfully approved event and generated ${generatedCount} OD letters. ${failedStudentIds.length} student(s) failed — retry by calling the endpoint again.`
      : `Successfully approved event and generated ${generatedCount} OD letters.`;

    return {
      message,
      event: updatedEvent,
      generatedCount,
      failedCount: failedStudentIds.length,
      failedStudentIds,
    };
  }

  /**
   * Public, unauthenticated lookup of a printed OD letter by the verification ID that
   * appears on the certificate. This is what makes an OD "verifiable": a professor
   * handed a printed letter can confirm it is genuine, current, and not revoked,
   * without needing a CampusFlow account.
   *
   * Deliberately returns the minimum needed to corroborate the printed page — no
   * emails, no IDs, no roll number — since anyone holding a verification ID can call it.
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

  static async getODLetterFilePath(verificationId: string, userId: string, role: Role) {
    const odLetter = await prisma.oDLetter.findUnique({
      where: { verificationId },
      include: { registration: { include: { event: { include: { club: true } } } } },
    });

    if (!odLetter) {
      throw new Error('OD Letter not found.');
    }

    if (odLetter.revoked) {
      throw new Error('This OD Letter has been revoked and is no longer valid.');
    }

    if (role === Role.STUDENT) {
      if (odLetter.studentId !== userId) {
        throw new Error('Not authorized to access this OD Letter.');
      }
    } else {
      const event = odLetter.registration.event;
      const club = event.club;
      const isCoordinator = club.createdById === userId;

      const membership = await prisma.clubMember.findUnique({
        where: { clubId_userId: { clubId: event.clubId, userId } }
      });
      const isLeader = membership?.role === 'HOD' || membership?.role === 'FACULTY';

      const isCoHost = await prisma.eventCoHost.findUnique({
        where: { eventId_userId: { eventId: event.id, userId } }
      }) !== null;

      if (
        event.organizerId !== userId &&
        !isCoHost &&
        !isCoordinator &&
        !isLeader &&
        role !== Role.ADMIN
      ) {
        throw new Error('Not authorized to access this OD Letter.');
      }
    }

    if (path.isAbsolute(odLetter.filePath)) {
      return odLetter.filePath;
    }

    return storageService.getFilePath(odLetter.filePath);
  }

  static async getMyODs(studentId: string) {
    return prisma.oDLetter.findMany({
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
    });
  }

  static async getEventODs(eventId: string, userId: string, role: Role) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new Error('Event not found.');

    const club = await prisma.club.findUnique({ where: { id: event.clubId } });
    const isCoordinator = club?.createdById === userId;

    const membership = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId: event.clubId, userId } }
    });
    const isLeader = membership?.role === 'HOD' || membership?.role === 'FACULTY';

    if (
      event.organizerId !== userId &&
      !isCoordinator &&
      !isLeader &&
      role !== Role.ADMIN
    ) {
      throw new Error('Not authorized to view ODs for this event.');
    }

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
        club: { select: { name: true, createdById: true } },
        coHosts: { select: { userId: true } },
        approvals: {
          where: { approved: true },
          orderBy: { timestamp: 'desc' },
          take: 1,
          include: { coordinator: { select: { name: true } } },
        },
      },
    });

    if (!event) throw new Error('Event not found.');

    const isCoHost = event.coHosts.some((ch) => ch.userId === userId);
    const isDeptCreator = event.club.createdById === userId;

    const membership = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId: event.clubId, userId } }
    });
    const isClubHOD = membership?.role === 'HOD';
    const isClubFaculty = membership?.role === 'FACULTY';

    if (
      event.organizerId !== userId &&
      !isCoHost &&
      !isDeptCreator &&
      !isClubHOD &&
      !isClubFaculty &&
      role !== Role.ADMIN
    ) {
      throw new Error('Not authorized to download OD letters for this event.');
    }

    if (event.status !== EventStatus.OD_GENERATED) {
      throw new Error('Consolidated OD letter is only available after HOD approval.');
    }

    // Fetch all checked in attendees
    const attendees = await prisma.attendance.findMany({
      where: { eventId },
      include: {
        registration: {
          include: {
            student: {
              select: {
                name: true,
                rollNumber: true,
                class: true,
                section: true,
              },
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
    


    const pdfBuffer = await generateConsolidatedODPDFBuffer({
      eventName: event.title,
      eventDate: event.date.toLocaleDateString(),
      eventDuration: event.duration.toString(),
      hostName: event.organizer.name,
      hodName,
      departmentName: event.club.name,
      students,
    });

    return pdfBuffer;
  }

  static async regenerateEventODs(eventId: string, userId: string, role: Role) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new Error('Event not found.');

    const ctx = await getEventManagementContext(eventId, event.clubId, event.organizerId, userId, role);
    if (!ctx.canManage) throw new Error('Not authorized to regenerate OD letters for this event.');

    const faculty = await prisma.user.findUnique({ where: { id: userId } });
    if (!faculty) throw new Error('Faculty coordinator not found.');

    const attendanceLogs = await prisma.attendance.findMany({
      where: { eventId },
      include: {
        registration: { include: { student: true, odLetter: true } },
      },
    });

    let regeneratedCount = 0;
    const failedStudentIds: string[] = [];

    for (const log of attendanceLogs) {
      const student = log.registration.student;
      const existingLetter = log.registration.odLetter;

      try {
        const verificationId = existingLetter?.verificationId || crypto.randomBytes(8).toString('hex').toUpperCase();
        const verificationUrl = this.verificationUrl(verificationId);
        const odData = {
          studentName: student.name,
          rollNumber: student.rollNumber || 'N/A',
          department: student.department || 'N/A',
          eventName: event.title,
          eventDate: event.date.toLocaleDateString(),
          eventDuration: event.duration.toString(),
          facultyName: faculty.name,
          approvalTimestamp: new Date().toLocaleString(),
          verificationId,
          verificationUrl,
          verificationQrDataUrl: await renderVerificationQR(verificationUrl),
        };

        const pdfBuffer = await generateODPDFBuffer(odData);
        const fileName = `od_letters/${verificationId}.pdf`;
        await storageService.saveFile(fileName, pdfBuffer);

        if (existingLetter) {
          await prisma.oDLetter.update({
            where: { id: existingLetter.id },
            data: { facultyId: userId, approvalTimestamp: new Date(), filePath: fileName },
          });
        } else {
          await prisma.oDLetter.create({
            data: {
              registrationId: log.registrationId,
              studentId: student.id,
              eventId,
              facultyId: userId,
              filePath: fileName,
              verificationId,
            },
          });
        }

        regeneratedCount++;
      } catch (err) {
        console.error(`[OD_REGEN_ERROR] Failed to regenerate OD for student ${student.id}:`, err);
        failedStudentIds.push(student.id);
      }
    }

    if (event.status !== EventStatus.OD_GENERATED) {
      await prisma.event.update({ where: { id: eventId }, data: { status: EventStatus.OD_GENERATED } });
    }

    await logAudit(userId, 'OD_BATCH_REGENERATE', 'Event', eventId, { count: regeneratedCount, failed: failedStudentIds.length });

    return {
      message: `Regenerated ${regeneratedCount} OD letter(s).${failedStudentIds.length > 0 ? ` ${failedStudentIds.length} failed.` : ''}`,
      regeneratedCount,
      failedCount: failedStudentIds.length,
    };
  }

  static async regenerateSingleOD(verificationId: string, userId: string, role: Role) {
    const odLetter = await prisma.oDLetter.findUnique({
      where: { verificationId },
      include: { registration: { include: { student: true, event: { include: { club: true } } } } },
    });
    if (!odLetter) throw new Error('OD Letter not found.');

    const event = odLetter.registration.event;
    const ctx = await getEventManagementContext(event.id, event.clubId, event.organizerId, userId, role);
    if (!ctx.canManage) throw new Error('Not authorized to regenerate this OD Letter.');

    const faculty = await prisma.user.findUnique({ where: { id: userId } });
    if (!faculty) throw new Error('Faculty coordinator not found.');

    const student = odLetter.registration.student;
    const verificationUrl = this.verificationUrl(verificationId);
    const odData = {
      studentName: student.name,
      rollNumber: student.rollNumber || 'N/A',
      department: student.department || 'N/A',
      eventName: event.title,
      eventDate: event.date.toLocaleDateString(),
      eventDuration: event.duration.toString(),
      facultyName: faculty.name,
      approvalTimestamp: new Date().toLocaleString(),
      verificationId,
      verificationUrl,
      verificationQrDataUrl: await renderVerificationQR(verificationUrl),
    };

    const pdfBuffer = await generateODPDFBuffer(odData);
    const fileName = `od_letters/${verificationId}.pdf`;
    await storageService.saveFile(fileName, pdfBuffer);

    const updated = await prisma.oDLetter.update({
      where: { id: odLetter.id },
      data: { facultyId: userId, approvalTimestamp: new Date(), filePath: fileName },
    });

    await logAudit(userId, 'OD_REGENERATE', 'ODLetter', odLetter.id, { eventId: event.id });

    return updated;
  }

  static async revokeOD(verificationId: string, userId: string, role: Role) {
    const odLetter = await prisma.oDLetter.findUnique({
      where: { verificationId },
      include: { registration: { include: { event: { include: { club: true } } } } },
    });
    if (!odLetter) throw new Error('OD Letter not found.');

    const event = odLetter.registration.event;
    const ctx = await getEventManagementContext(event.id, event.clubId, event.organizerId, userId, role);
    if (!ctx.canManage) throw new Error('Not authorized to revoke this OD Letter.');

    if (odLetter.revoked) throw new Error('This OD Letter is already revoked.');

    const updated = await prisma.oDLetter.update({
      where: { id: odLetter.id },
      data: { revoked: true },
    });

    await logAudit(userId, 'OD_REVOKE', 'ODLetter', odLetter.id, { eventId: event.id });

    await notifyUser(
      odLetter.studentId,
      'On-Duty letter revoked',
      `Your OD letter for "${event.title}" (verification ID ${verificationId}) has been revoked and is no longer valid.`,
      { email: true }
    );

    return updated;
  }
}
