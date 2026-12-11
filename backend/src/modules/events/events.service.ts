import { prisma } from '../../config/db';
import { EventStatus, Prisma, Role, RegistrationStatus, PaymentStatus } from '@prisma/client';
import { logAudit } from '../../utils/audit';
import {
  PRIVATE_EVENT_STATUSES,
  PUBLIC_EVENT_STATUSES,
  validateStatusTransition,
} from './events.utils';
import { storageService } from '../../utils/storage';
import {
  assertCanManageEvent,
  assertCanReviewEvent,
  canHodAccessEvent,
  normalizeDepartment,
} from '../../domain/authz';
import { PRIVILEGED_CLUB_ROLES } from '../../utils/clubRoles';
import { notifyUser } from '../../utils/notify';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors';

const csvField = (value: unknown): string => {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const toCsv = (headers: string[], rows: (string | number)[][]): string => {
  const lines = [headers.map(csvField).join(',')];
  for (const row of rows) {
    lines.push(row.map(csvField).join(','));
  }
  return lines.join('\n');
};

const deleteLocalPoster = async (poster?: string | null) => {
  if (!poster?.startsWith('posters/')) return;
  try {
    await storageService.deleteFile(poster);
  } catch (err) {
    console.error(`[POSTER_CLEANUP_ERROR] Failed to delete poster ${poster}:`, err);
  }
};

export class EventsService {
  private static async resolvePosterPath(poster?: string): Promise<string | undefined> {
    if (!poster) return undefined;
    if (!poster.startsWith('data:')) return poster;

    const matches = poster.match(/^data:([A-Za-z-+/]+);base64,(.+)$/);
    if (!matches || matches.length !== 3) {
      throw new BadRequestError('Invalid poster image format.');
    }

    const extension = (matches[1].split('/')[1] || 'png').toLowerCase();
    const allowedExtensions = ['png', 'jpg', 'jpeg', 'gif', 'webp'];
    if (!allowedExtensions.includes(extension)) {
      throw new BadRequestError('Invalid poster image extension.');
    }

    const buffer = Buffer.from(matches[2], 'base64');
    const filename = `posters/poster_${Date.now()}_${Math.random().toString(36).slice(2, 11)}.${extension}`;
    await storageService.saveFile(filename, buffer);
    return filename;
  }

  static async createEvent(data: {
    title: string;
    description: string;
    date: Date;
    registrationDeadline?: Date | null;
    duration: number;
    location: string;
    category?: string | null;
    capacity: number;
    isPaid: boolean;
    price?: number;
    clubId: string;
    organizerId: string;
    poster?: string;
  }) {
    const club = await prisma.club.findUnique({ where: { id: data.clubId } });
    if (!club) throw new NotFoundError('Club not found.');

    if (data.registrationDeadline && data.registrationDeadline.getTime() > data.date.getTime()) {
      throw new BadRequestError('Registration deadline cannot be after the event start time.');
    }

    const posterPath = (await this.resolvePosterPath(data.poster)) ?? null;

    const event = await prisma.event.create({
      data: {
        title: data.title,
        description: data.description,
        date: data.date,
        registrationDeadline: data.registrationDeadline ?? null,
        duration: data.duration,
        location: data.location,
        category: data.category?.trim() || null,
        capacity: data.capacity,
        remainingSeats: data.capacity,
        isPaid: data.isPaid,
        price: data.isPaid ? (data.price ?? 0) : 0.0,
        status: EventStatus.DRAFT,
        clubId: data.clubId,
        organizerId: data.organizerId,
        poster: posterPath,
      },
    });

    await logAudit(data.organizerId, 'EVENT_CREATE', 'Event', event.id);

    return event;
  }

  static async updateEvent(
    id: string,
    userId: string,
    role: Role,
    data: Partial<{
      title: string;
      description: string;
      date: Date;
      registrationDeadline: Date | null;
      duration: number;
      location: string;
      category: string | null;
      capacity: number;
      isPaid: boolean;
      price: number;
      poster: string;
    }>
  ) {
    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) throw new NotFoundError('Event not found.');

    await assertCanManageEvent(event, userId, role, 'Not authorized to update this event.');

    if (event.status !== EventStatus.DRAFT && event.status !== EventStatus.REJECTED && role !== Role.ADMIN) {
      throw new BadRequestError('Can only update draft or rejected events.');
    }

    const effectiveDate = data.date ?? event.date;
    const effectiveDeadline =
      data.registrationDeadline !== undefined ? data.registrationDeadline : event.registrationDeadline;
    if (effectiveDeadline && effectiveDeadline.getTime() > effectiveDate.getTime()) {
      throw new BadRequestError('Registration deadline cannot be after the event start time.');
    }

    let remainingSeats = event.remainingSeats;
    if (data.capacity !== undefined) {
      remainingSeats = event.remainingSeats + (data.capacity - event.capacity);
      if (remainingSeats < 0) {
        throw new BadRequestError('New capacity is less than currently registered seats.');
      }
    }

    const posterPath = await this.resolvePosterPath(data.poster);

    const updatedEvent = await prisma.event.update({
      where: { id },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.date !== undefined ? { date: data.date } : {}),
        ...(data.registrationDeadline !== undefined
          ? { registrationDeadline: data.registrationDeadline }
          : {}),
        ...(data.duration !== undefined ? { duration: data.duration } : {}),
        ...(data.location !== undefined ? { location: data.location } : {}),
        ...(data.category !== undefined ? { category: data.category?.trim() || null } : {}),
        ...(data.capacity !== undefined ? { capacity: data.capacity } : {}),
        ...(data.isPaid !== undefined ? { isPaid: data.isPaid } : {}),
        ...(data.price !== undefined ? { price: data.price } : {}),
        remainingSeats,
        ...(posterPath !== undefined ? { poster: posterPath } : {}),
      },
    });

    if (posterPath !== undefined && event.poster && event.poster !== posterPath) {
      await deleteLocalPoster(event.poster);
    }

    await logAudit(userId, 'EVENT_UPDATE', 'Event', event.id, data);

    return updatedEvent;
  }

  static async submitForApproval(id: string, userId: string, role: Role) {
    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) throw new NotFoundError('Event not found.');

    await assertCanManageEvent(event, userId, role, 'Not authorized to submit this event.');

    if (!validateStatusTransition(event.status, EventStatus.PENDING_APPROVAL)) {
      throw new BadRequestError(`Cannot submit event for approval from status: ${event.status}`);
    }

    const updated = await prisma.event.update({
      where: { id },
      data: { status: EventStatus.PENDING_APPROVAL },
    });

    await logAudit(userId, 'EVENT_SUBMIT', 'Event', id);

    return updated;
  }

  static async reviewEvent(
    id: string,
    coordinatorId: string,
    role: Role,
    approved: boolean,
    comments?: string
  ) {
    const event = await prisma.event.findUnique({
      where: { id },
      include: { club: { select: { department: true } } },
    });
    if (!event) throw new NotFoundError('Event not found.');

    await assertCanReviewEvent(event, coordinatorId, role);

    const nextStatus = approved ? EventStatus.APPROVED : EventStatus.REJECTED;

    if (!validateStatusTransition(event.status, nextStatus)) {
      throw new BadRequestError(`Cannot transition event to ${nextStatus} from status: ${event.status}`);
    }

    const [updatedEvent] = await prisma.$transaction([
      prisma.event.update({
        where: { id },
        data: { status: nextStatus },
      }),
      prisma.eventApproval.create({
        data: {
          eventId: id,
          coordinatorId,
          approved,
          comments,
        },
      }),
    ]);

    await logAudit(coordinatorId, approved ? 'EVENT_APPROVE' : 'EVENT_REJECT', 'Event', id, { comments });

    return updatedEvent;
  }

  static async updateStatus(id: string, userId: string, role: Role, nextStatus: EventStatus) {
    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) throw new NotFoundError('Event not found.');

    await assertCanManageEvent(event, userId, role, 'Not authorized to change status of this event.');

    if (!validateStatusTransition(event.status, nextStatus)) {
      throw new BadRequestError(`Cannot transition event from ${event.status} to ${nextStatus}`);
    }

    const updated = await prisma.event.update({
      where: { id },
      data: { status: nextStatus },
    });

    await logAudit(userId, `EVENT_STATUS_TO_${nextStatus}`, 'Event', id);

    return updated;
  }

  /**
   * Advances events whose scheduled start/end time has passed so the pipeline
   * does not stall waiting on manual clicks. Intentionally stops at COMPLETED:
   * ATTENDANCE_VERIFIED and OD_GENERATED require explicit HOD sign-off.
   */
  static async advanceLifecycle(now: Date = new Date()) {
    const started = await prisma.event.findMany({
      where: {
        status: { in: [EventStatus.APPROVED, EventStatus.REGISTRATION_CLOSED] },
        date: { lte: now },
      },
      select: { id: true, date: true, duration: true },
    });

    let toOngoing = 0;
    let toCompleted = 0;

    for (const event of started) {
      const endsAt = new Date(event.date.getTime() + event.duration * 60 * 1000);
      // Events whose entire window elapsed before the sweep ran jump straight to COMPLETED.
      const next = now >= endsAt ? EventStatus.COMPLETED : EventStatus.ONGOING;

      await prisma.event.update({ where: { id: event.id }, data: { status: next } });
      await logAudit(null, `EVENT_AUTO_STATUS_TO_${next}`, 'Event', event.id);
      if (next === EventStatus.COMPLETED) toCompleted++;
      else toOngoing++;
    }

    const ongoing = await prisma.event.findMany({
      where: { status: EventStatus.ONGOING },
      select: { id: true, date: true, duration: true },
    });

    for (const event of ongoing) {
      const endsAt = new Date(event.date.getTime() + event.duration * 60 * 1000);
      if (now < endsAt) continue;
      await prisma.event.update({
        where: { id: event.id },
        data: { status: EventStatus.COMPLETED },
      });
      await logAudit(null, 'EVENT_AUTO_STATUS_TO_COMPLETED', 'Event', event.id);
      toCompleted++;
    }

    return { toOngoing, toCompleted };
  }

  /**
   * Reminds active registrants ahead of an event. Uses an AuditLog entry as the
   * dedupe marker to avoid a dedicated schema column for a scheduling detail.
   */
  static async sendUpcomingEventReminders(windowMs: number, now: Date = new Date()) {
    const upcoming = await prisma.event.findMany({
      where: {
        status: { in: [EventStatus.APPROVED, EventStatus.REGISTRATION_CLOSED] },
        date: { gt: now, lte: new Date(now.getTime() + windowMs) },
      },
      select: { id: true, title: true, date: true, location: true },
    });

    let remindedEvents = 0;

    for (const event of upcoming) {
      const alreadySent = await prisma.auditLog.findFirst({
        where: { action: 'EVENT_REMINDER_SENT', entityType: 'Event', entityId: event.id },
      });
      if (alreadySent) continue;

      const registrations = await prisma.registration.findMany({
        where: { eventId: event.id, status: RegistrationStatus.ACTIVE },
        select: { studentId: true },
      });

      await logAudit(null, 'EVENT_REMINDER_SENT', 'Event', event.id, {
        recipients: registrations.length,
      });

      await Promise.all(
        registrations.map((r) =>
          notifyUser(
            r.studentId,
            `Tomorrow: ${event.title}`,
            `"${event.title}" starts at ${event.date.toLocaleString()} in ${event.location}. Have your ticket QR code ready at the gate.`,
            { email: true }
          ).catch((err) => console.error('[EVENT_REMINDER_ERROR]', err))
        )
      );

      remindedEvents++;
    }

    return { remindedEvents };
  }

  static async getPublicUpcoming() {
    return prisma.event.findMany({
      where: {
        status: { in: [EventStatus.APPROVED, EventStatus.ONGOING] },
        OR: [{ status: EventStatus.ONGOING }, { date: { gte: new Date() } }],
      },
      select: {
        id: true,
        title: true,
        date: true,
        registrationDeadline: true,
        duration: true,
        location: true,
        category: true,
        capacity: true,
        remainingSeats: true,
        isPaid: true,
        price: true,
        status: true,
        club: { select: { name: true, department: true } },
      },
      orderBy: { date: 'asc' },
      take: 6,
    });
  }

  static async getEventIcs(eventId: string, userId: string, role: Role): Promise<string> {
    const event = await this.getEventById(eventId, userId, role);
    const fmtUtc = (d: Date) =>
      d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    const esc = (s: string) =>
      s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
    const end = new Date(event.date.getTime() + event.duration * 60 * 1000);

    return [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//CampusFlow//Event Calendar//EN',
      'BEGIN:VEVENT',
      `UID:${event.id}@campusflow`,
      `DTSTAMP:${fmtUtc(new Date())}`,
      `DTSTART:${fmtUtc(event.date)}`,
      `DTEND:${fmtUtc(end)}`,
      `SUMMARY:${esc(event.title)}`,
      `LOCATION:${esc(event.location)}`,
      `DESCRIPTION:${esc(event.description)}`,
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ].join('\r\n');
  }

  static async getEvents(filters: {
    status?: EventStatus;
    statuses?: EventStatus[];
    clubId?: string;
    role?: Role;
    userId?: string;
    onlyManage?: boolean;
    page?: number;
    limit?: number;
    search?: string;
    feeType?: 'FREE' | 'PAID';
    dateFrom?: string;
    dateTo?: string;
    availableOnly?: boolean;
  }) {
    const where: Prisma.EventWhereInput = {};
    const page = filters.page || 1;
    const limit = filters.limit || 10;
    const skip = (page - 1) * limit;

    if (filters.clubId) {
      where.clubId = filters.clubId;
    }

    if (filters.search) {
      where.OR = [
        { title: { contains: filters.search, mode: 'insensitive' } },
        { description: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    if (filters.feeType === 'PAID') {
      where.isPaid = true;
    } else if (filters.feeType === 'FREE') {
      where.isPaid = false;
    }

    if (filters.dateFrom || filters.dateTo) {
      where.date = {
        ...(filters.dateFrom ? { gte: new Date(filters.dateFrom) } : {}),
        ...(filters.dateTo ? { lte: new Date(filters.dateTo) } : {}),
      };
    }

    if (filters.availableOnly) {
      where.remainingSeats = { gt: 0 };
    }

    // Preserve any search-derived `where.OR` by joining extra OR groups under `where.AND`.
    const mergeOrClause = (extraOr: Prisma.EventWhereInput[]) => {
      if (where.OR) {
        const existingAnd = Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : [];
        where.AND = [...existingAnd, { OR: where.OR }, { OR: extraOr }];
        delete where.OR;
      } else {
        where.OR = extraOr;
      }
    };

    const managerFilters = (userId: string): Prisma.EventWhereInput[] => [
      { organizerId: userId },
      { club: { createdById: userId } },
      { coHosts: { some: { userId } } },
      { club: { members: { some: { userId, role: { in: [...PRIVILEGED_CLUB_ROLES] } } } } },
    ];

    const requestedStatuses = filters.statuses?.length
      ? filters.statuses
      : filters.status
        ? [filters.status]
        : null;
    const statusCondition = requestedStatuses
      ? requestedStatuses.length === 1
        ? requestedStatuses[0]
        : { in: requestedStatuses }
      : undefined;

    if (filters.onlyManage && filters.userId) {
      if (filters.role !== Role.ADMIN) {
        mergeOrClause(managerFilters(filters.userId));
      }
      if (statusCondition) {
        where.status = statusCondition;
      }
    } else if (filters.role === Role.ADMIN) {
      if (statusCondition) {
        where.status = statusCondition;
      }
    } else if (filters.role === Role.HOD && filters.userId) {
      const hodUser = await prisma.user.findUnique({
        where: { id: filters.userId },
        select: { department: true },
      });
      const hodDept = normalizeDepartment(hodUser?.department);
      const hodScopes: Prisma.EventWhereInput[] = [...managerFilters(filters.userId)];
      if (hodDept) {
        hodScopes.push({ club: { department: { equals: hodDept, mode: 'insensitive' } } });
      }
      mergeOrClause(hodScopes);
      if (statusCondition) {
        where.status = statusCondition;
      }
    } else {
      const publicStatuses = [...PUBLIC_EVENT_STATUSES];

      if (requestedStatuses && statusCondition) {
        where.status = statusCondition;
        if (requestedStatuses.some((s) => !publicStatuses.includes(s))) {
          mergeOrClause([
            { status: { in: publicStatuses } },
            ...(filters.userId ? managerFilters(filters.userId) : []),
          ]);
        }
      } else {
        mergeOrClause([
          { status: { in: publicStatuses } },
          ...(filters.userId ? managerFilters(filters.userId) : []),
        ]);
      }
    }

    const [events, total] = await Promise.all([
      prisma.event.findMany({
        where,
        include: {
          club: { select: { id: true, name: true } },
          organizer: { select: { id: true, name: true } },
          _count: { select: { registrations: true, attendance: true } },
        },
        orderBy: { date: 'asc' },
        skip,
        take: limit,
      }),
      prisma.event.count({ where }),
    ]);

    if (events.length === 0) {
      return { events: [], total, page };
    }

    const eventIds = events.map((e) => e.id);

    const [waitlistGroups, activeGroups] = await Promise.all([
      prisma.registration.groupBy({
        by: ['eventId'],
        where: { eventId: { in: eventIds }, status: RegistrationStatus.WAITLISTED },
        _count: { _all: true },
      }),
      prisma.registration.groupBy({
        by: ['eventId'],
        where: { eventId: { in: eventIds }, status: RegistrationStatus.ACTIVE },
        _count: { _all: true },
      }),
    ]);

    const includeFinancials =
      filters.role === Role.ADMIN || filters.role === Role.HOD || filters.role === Role.FACULTY;
    const paidEventIds = includeFinancials ? events.filter((e) => e.isPaid).map((e) => e.id) : [];
    const revenueByEvent = new Map<string, { collected: number; pending: number }>();

    if (paidEventIds.length > 0) {
      const paymentSums = await prisma.$queryRaw<
        { eventId: string; status: PaymentStatus; total: Prisma.Decimal | null }[]
      >`
        SELECT r."eventId", p."status", SUM(p."amount") AS "total"
        FROM "Payment" p
        INNER JOIN "Registration" r ON r."id" = p."registrationId"
        WHERE r."eventId" IN (${Prisma.join(paidEventIds)})
          AND p."status" IN ('PAID', 'PENDING')
        GROUP BY r."eventId", p."status"
      `;

      for (const row of paymentSums) {
        const entry = revenueByEvent.get(row.eventId) ?? { collected: 0, pending: 0 };
        const amount = Number(row.total ?? 0);
        if (row.status === PaymentStatus.PAID) entry.collected = amount;
        else if (row.status === PaymentStatus.PENDING) entry.pending = amount;
        revenueByEvent.set(row.eventId, entry);
      }
    }

    const waitlistByEvent = new Map(waitlistGroups.map((g) => [g.eventId, g._count._all]));
    const activeByEvent = new Map(activeGroups.map((g) => [g.eventId, g._count._all]));

    const enriched = events.map((event) => ({
      ...event,
      waitlistCount: waitlistByEvent.get(event.id) ?? 0,
      activeCount: activeByEvent.get(event.id) ?? 0,
      ...(includeFinancials
        ? {
            revenueCollected: revenueByEvent.get(event.id)?.collected ?? 0,
            revenuePending: revenueByEvent.get(event.id)?.pending ?? 0,
          }
        : {}),
    }));

    return { events: enriched, total, page };
  }

  static async getEventById(id: string, userId: string, role: Role) {
    const event = await prisma.event.findUnique({
      where: { id },
      include: {
        club: { select: { id: true, name: true, department: true } },
        organizer: { select: { id: true, name: true, email: true } },
        approvals: {
          include: { coordinator: { select: { name: true } } },
        },
        volunteers: {
          include: { user: { select: { id: true, name: true, email: true } } },
        },
        coHosts: {
          include: { user: { select: { id: true, name: true, email: true } } },
        },
        _count: { select: { registrations: true, attendance: true } },
      },
    });

    if (!event) throw new NotFoundError('Event not found.');

    if (PRIVATE_EVENT_STATUSES.includes(event.status)) {
      const allowed = await canHodAccessEvent(event, userId, role);
      if (!allowed) {
        throw new ForbiddenError('Not authorized to view this event.');
      }
    }

    return event;
  }

  static async assignCoHost(eventId: string, email: string, userId: string, role: Role) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundError('Event not found.');

    await assertCanManageEvent(event, userId, role, 'Only event managers or admins can assign co-hosts.');

    const coHostUser = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!coHostUser) {
      throw new NotFoundError('User not found. Ensure they have registered an account.');
    }

    if (coHostUser.role !== Role.FACULTY && coHostUser.role !== Role.HOD) {
      throw new BadRequestError('Only faculty members or HODs can be assigned as co-hosts.');
    }

    const coHost = await prisma.eventCoHost.create({
      data: {
        eventId,
        userId: coHostUser.id,
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
    });

    await logAudit(userId, 'EVENT_ASSIGN_COHOST', 'Event', eventId, { coHostId: coHostUser.id });

    return coHost;
  }

  static async deleteEvent(id: string, adminId: string) {
    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) throw new NotFoundError('Event not found.');

    const deleted = await prisma.event.delete({ where: { id } });
    await deleteLocalPoster(event.poster);
    await logAudit(adminId, 'EVENT_DELETE', 'Event', id, { title: event.title });
    return deleted;
  }

  static async getEventAnalytics(eventId: string, userId: string, role: Role) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundError('Event not found.');

    await assertCanManageEvent(event, userId, role, 'Not authorized to view analytics for this event.');

    const [registrations, attendanceCount] = await Promise.all([
      prisma.registration.findMany({
        where: { eventId },
        include: { payment: true },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.attendance.count({ where: { eventId } }),
    ]);

    const statusBreakdown: Record<string, number> = {
      ACTIVE: 0,
      PENDING: 0,
      WAITLISTED: 0,
      CANCELLED: 0,
    };
    let collected = 0;
    let pending = 0;
    const byDay = new Map<string, number>();

    for (const reg of registrations) {
      statusBreakdown[reg.status] = (statusBreakdown[reg.status] || 0) + 1;

      if (reg.payment) {
        if (reg.payment.status === PaymentStatus.PAID) {
          collected += Number(reg.payment.amount);
        } else if (reg.payment.status === PaymentStatus.PENDING) {
          pending += Number(reg.payment.amount);
        }
      }

      const day = reg.createdAt.toISOString().slice(0, 10);
      byDay.set(day, (byDay.get(day) || 0) + 1);
    }

    const sortedDays = Array.from(byDay.keys()).sort();
    let cumulative = 0;
    const registrationTrend = sortedDays.map((date) => {
      const signups = byDay.get(date)!;
      cumulative += signups;
      return { date, signups, cumulative };
    });

    const totalRegistrations = registrations.length;
    const checkInRate = totalRegistrations > 0 ? attendanceCount / totalRegistrations : 0;

    return {
      totalRegistrations,
      checkInRate,
      revenue: { collected, pending },
      registrationTrend,
      statusBreakdown,
    };
  }

  static async exportEventCsv(
    eventId: string,
    type: 'registrations' | 'attendance',
    userId: string,
    role: Role
  ): Promise<string> {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundError('Event not found.');

    await assertCanManageEvent(event, userId, role, 'Not authorized to export data for this event.');

    if (type === 'registrations') {
      const registrations = await prisma.registration.findMany({
        where: { eventId },
        include: {
          student: { select: { name: true, email: true, rollNumber: true, department: true } },
          payment: true,
        },
        orderBy: { createdAt: 'asc' },
      });

      return toCsv(
        ['Name', 'Email', 'Roll Number', 'Department', 'Status', 'Payment Status', 'Amount', 'Registered At'],
        registrations.map((r) => [
          r.student.name,
          r.student.email,
          r.student.rollNumber || '',
          r.student.department || '',
          r.status,
          r.payment?.status || 'N/A',
          r.payment ? Number(r.payment.amount).toFixed(2) : '',
          r.createdAt.toISOString(),
        ])
      );
    }

    const attendance = await prisma.attendance.findMany({
      where: { eventId },
      include: {
        registration: { include: { student: { select: { name: true, rollNumber: true, department: true } } } },
        volunteer: { select: { name: true, email: true } },
      },
      orderBy: { scannedAt: 'asc' },
    });

    return toCsv(
      ['Name', 'Roll Number', 'Department', 'Scanned At', 'Scanned By'],
      attendance.map((a) => [
        a.registration.student.name,
        a.registration.student.rollNumber || '',
        a.registration.student.department || '',
        a.scannedAt.toISOString(),
        a.volunteer.name,
      ])
    );
  }

  static async getAnnouncements(eventId: string, userId: string, role: Role) {
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      include: { club: { select: { department: true } } },
    });
    if (!event) throw new NotFoundError('Event not found.');

    if (PRIVATE_EVENT_STATUSES.includes(event.status)) {
      const allowed = await canHodAccessEvent(event, userId, role);
      if (!allowed) {
        throw new ForbiddenError('Not authorized to view announcements for this event.');
      }
    }

    return prisma.eventAnnouncement.findMany({
      where: { eventId },
      orderBy: { createdAt: 'desc' },
    });
  }

  static async postAnnouncement(eventId: string, content: string, userId: string, role: Role) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundError('Event not found.');

    await assertCanManageEvent(event, userId, role, 'Not authorized to post announcements for this event.');

    const announcement = await prisma.eventAnnouncement.create({
      data: { eventId, content },
    });

    const registrants = await prisma.registration.findMany({
      where: { eventId, status: { not: RegistrationStatus.CANCELLED } },
      select: { studentId: true },
    });

    await Promise.all(
      registrants.map((r) =>
        notifyUser(r.studentId, `Announcement: ${event.title}`, content).catch((err) => {
          console.error(`[ANNOUNCEMENT_NOTIFY_ERROR] Failed to notify user ${r.studentId}:`, err);
        })
      )
    );

    await logAudit(userId, 'EVENT_ANNOUNCEMENT_POST', 'Event', eventId, { announcementId: announcement.id });

    return announcement;
  }
}
