import { prisma } from '../../config/db';
import { EventStatus, Role, RegistrationStatus, PaymentStatus } from '@prisma/client';
import { logAudit } from '../../utils/audit';
import { validateStatusTransition } from './events.utils';
import { storageService } from '../../utils/storage';
import { getEventManagementContext } from '../../utils/eventAuthz';
import { notifyUser } from '../../utils/notify';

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

export class EventsService {
  static async savePosterBase64(base64Str: string): Promise<string> {
    const matches = base64Str.match(/^data:([A-Za-z-+/]+);base64,(.+)$/);
    if (!matches || matches.length !== 3) {
      throw new Error('Invalid poster image format.');
    }
    const fileType = matches[1];
    const extension = (fileType.split('/')[1] || 'png').toLowerCase();
    const allowedExtensions = ['png', 'jpg', 'jpeg', 'gif', 'webp'];
    if (!allowedExtensions.includes(extension)) {
      throw new Error('Invalid poster image extension.');
    }
    const buffer = Buffer.from(matches[2], 'base64');
    const filename = `posters/poster_${Date.now()}_${Math.random().toString(36).substr(2, 9)}.${extension}`;
    await storageService.saveFile(filename, buffer);
    return filename;
  }
  static async createEvent(data: {
    title: string;
    description: string;
    date: Date;
    duration: number;
    location: string;
    capacity: number;
    isPaid: boolean;
    price: number;
    clubId: string;
    organizerId: string;
    poster?: string;
  }) {
    const club = await prisma.club.findUnique({ where: { id: data.clubId } });
    if (!club) throw new Error('Club not found.');

    const user = await prisma.user.findUnique({ where: { id: data.organizerId } });
    if (!user) throw new Error('User not found.');

    if (user.role !== Role.ADMIN && user.role !== Role.FACULTY && user.role !== Role.HOD) {
      throw new Error('Only faculty coordinators, HODs, or admins can create events.');
    }

    let posterPath: string | null = null;
    if (data.poster) {
      if (data.poster.startsWith('data:')) {
        posterPath = await this.savePosterBase64(data.poster);
      } else {
        posterPath = data.poster;
      }
    }

    const event = await prisma.event.create({
      data: {
        title: data.title,
        description: data.description,
        date: data.date,
        duration: data.duration,
        location: data.location,
        capacity: data.capacity,
        remainingSeats: data.capacity,
        isPaid: data.isPaid,
        price: data.isPaid ? data.price : 0.0,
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
    organizerId: string,
    role: Role,
    data: Partial<{
      title: string;
      description: string;
      date: Date;
      duration: number;
      location: string;
      capacity: number;
      isPaid: boolean;
      price: number;
      poster: string;
    }>
  ) {
    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) throw new Error('Event not found.');

    const coHost = await prisma.eventCoHost.findUnique({
      where: { eventId_userId: { eventId: id, userId: organizerId } },
    });
    const isCoHost = !!coHost;
    if (event.organizerId !== organizerId && role !== Role.ADMIN && role !== Role.HOD && !isCoHost) {
      throw new Error('Not authorized to update this event.');
    }

    if (event.status !== EventStatus.DRAFT && event.status !== EventStatus.REJECTED && role !== Role.ADMIN) {
      throw new Error('Can only update draft or rejected events.');
    }

    let remainingSeats = event.remainingSeats;
    if (data.capacity !== undefined) {
      const seatsDifference = data.capacity - event.capacity;
      remainingSeats = event.remainingSeats + seatsDifference;
      if (remainingSeats < 0) {
        throw new Error('New capacity is less than currently registered seats.');
      }
    }

    let posterPath: string | undefined = undefined;
    if (data.poster) {
      if (data.poster.startsWith('data:')) {
        posterPath = await this.savePosterBase64(data.poster);
      } else {
        posterPath = data.poster;
      }
    }

    // Extract poster from data to avoid passing base64 directly to prisma update
    const { poster, ...prismaUpdateData } = data;

    const updatedEvent = await prisma.event.update({
      where: { id },
      data: {
        ...prismaUpdateData,
        remainingSeats,
        ...(posterPath !== undefined ? { poster: posterPath } : {}),
      },
    });

    await logAudit(organizerId, 'EVENT_UPDATE', 'Event', event.id, data);

    return updatedEvent;
  }

  static async submitForApproval(id: string, organizerId: string) {
    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) throw new Error('Event not found.');

    const coHost = await prisma.eventCoHost.findUnique({
      where: { eventId_userId: { eventId: id, userId: organizerId } },
    });
    const isCoHost = !!coHost;
    if (event.organizerId !== organizerId && !isCoHost) {
      throw new Error('Not authorized to submit this event.');
    }

    if (!validateStatusTransition(event.status, EventStatus.PENDING_APPROVAL)) {
      throw new Error(`Cannot submit event for approval from status: ${event.status}`);
    }

    const updated = await prisma.event.update({
      where: { id },
      data: { status: EventStatus.PENDING_APPROVAL },
    });

    await logAudit(organizerId, 'EVENT_SUBMIT', 'Event', id);

    return updated;
  }

  static async reviewEvent(
    id: string,
    coordinatorId: string,
    approved: boolean,
    comments?: string
  ) {
    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) throw new Error('Event not found.');

    const user = await prisma.user.findUnique({ where: { id: coordinatorId } });
    if (user?.role !== Role.HOD && user?.role !== Role.ADMIN) {
      throw new Error('Only the HOD or admin can review this event.');
    }

    const nextStatus = approved ? EventStatus.APPROVED : EventStatus.REJECTED;

    if (!validateStatusTransition(event.status, nextStatus)) {
      throw new Error(`Cannot transition event to ${nextStatus} from status: ${event.status}`);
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
    if (!event) throw new Error('Event not found.');

    const coHost = await prisma.eventCoHost.findUnique({
      where: { eventId_userId: { eventId: id, userId } },
    });
    const isCoHost = !!coHost;
    if (event.organizerId !== userId && role !== Role.ADMIN && role !== Role.HOD && !isCoHost) {
      throw new Error('Not authorized to change status of this event.');
    }

    if (!validateStatusTransition(event.status, nextStatus)) {
      throw new Error(`Cannot transition event from ${event.status} to ${nextStatus}`);
    }

    const updated = await prisma.event.update({
      where: { id },
      data: { status: nextStatus },
    });

    await logAudit(userId, `EVENT_STATUS_TO_${nextStatus}`, 'Event', id);

    return updated;
  }

  /**
   * Advances events whose scheduled time has passed, so the pipeline does not stall
   * waiting for an organiser to remember to click a status button.
   *
   *   APPROVED / REGISTRATION_CLOSED -> ONGOING   once the start time is reached
   *   ONGOING                        -> COMPLETED once the end time is reached
   *
   * It deliberately stops at COMPLETED. Everything past that point (ATTENDANCE_VERIFIED,
   * OD_GENERATED) represents a human decision — a HOD signing off on who actually
   * attended — and must never happen automatically.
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
      // An event whose whole window elapsed before the sweep ran (server restart,
      // very short event) jumps straight to COMPLETED rather than sitting in ONGOING.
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
   * Reminds registered students the day before an event. Dedupe uses the audit log
   * rather than a new column: one EVENT_REMINDER_SENT row per event is the marker,
   * which keeps this additive and avoids a migration for a scheduling detail.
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

      await logAudit(null, 'EVENT_REMINDER_SENT', 'Event', event.id, {
        recipients: registrations.length,
      });
      remindedEvents++;
    }

    return { remindedEvents };
  }

  static async getEvents(filters: {
    status?: EventStatus;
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
    const where: any = {};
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

    if (filters.dateFrom) {
      where.date = { ...where.date, gte: new Date(filters.dateFrom) };
    }
    if (filters.dateTo) {
      where.date = { ...where.date, lte: new Date(filters.dateTo) };
    }

    if (filters.availableOnly) {
      where.remainingSeats = { gt: 0 };
    }

    // Merges an additional OR-clause into `where` alongside any existing OR from the
    // search filter above, without clobbering it. Applying an `ownerOr` array directly
    // as `where.OR` when a search-derived `where.OR` already exists would silently
    // overwrite the search terms; wrapping both under `where.AND` preserves both
    // conditions (a Prisma `AND` of two `OR` groups, not an `OR` wrapped in another array).
    const mergeOwnerOr = (ownerOr: any[]) => {
      if (where.OR) {
        where.AND = [...(where.AND || []), { OR: where.OR }, { OR: ownerOr }];
        delete where.OR;
      } else {
        where.OR = ownerOr;
      }
    };

    // A club coordinator or leader is the intended approver for events submitted by
    // other members of their own department — not just the event's organizer, the
    // club's creator, or an explicitly assigned co-host.
    const coordinatorOr = (userId: string) => ({
      club: { members: { some: { userId, role: { in: ['COORDINATOR', 'LEADER'] } } } },
    });

    if (filters.onlyManage && filters.userId) {
      mergeOwnerOr([
        { organizerId: filters.userId },
        { club: { createdById: filters.userId } },
        { coHosts: { some: { userId: filters.userId } } },
        coordinatorOr(filters.userId),
      ]);
      if (filters.status) {
        where.status = filters.status;
      }
    } else if (filters.role === Role.ADMIN) {
      if (filters.status) {
        where.status = filters.status;
      }
    } else {
      const publicStatuses = [
        EventStatus.APPROVED,
        EventStatus.REGISTRATION_CLOSED,
        EventStatus.ONGOING,
        EventStatus.COMPLETED,
        EventStatus.ATTENDANCE_VERIFIED,
        EventStatus.OD_GENERATED,
      ];

      if (filters.status) {
        where.status = filters.status;
        if (!(publicStatuses as any[]).includes(filters.status) && filters.userId) {
          mergeOwnerOr([
            { organizerId: filters.userId },
            { club: { createdById: filters.userId } },
            { coHosts: { some: { userId: filters.userId } } },
            coordinatorOr(filters.userId),
          ]);
        }
      } else {
        mergeOwnerOr([
          { status: { in: publicStatuses } },
          { organizerId: filters.userId },
          { club: { createdById: filters.userId } },
          { coHosts: { some: { userId: filters.userId } } },
          ...(filters.userId ? [coordinatorOr(filters.userId)] : []),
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
      return { events: [], total, page, limit };
    }

    // Per-event waitlist depth and revenue. Two grouped queries scoped to the page's
    // event ids, rather than sub-selects on every row — the organiser dashboard reads
    // these on every event card and they were previously always zero (NEW-002).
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

    // Revenue has to be per event, which groupBy cannot express across the relation.
    // Only paid events need it, so these aggregates are bounded by the paid events on
    // this page — usually zero or a handful.
    const paidEventIds = events.filter((e) => e.isPaid).map((e) => e.id);
    const revenueByEvent = new Map<string, { collected: number; pending: number }>();

    await Promise.all(
      paidEventIds.map(async (eventId) => {
        const [paid, pending] = await Promise.all([
          prisma.payment.aggregate({
            where: { status: PaymentStatus.PAID, registration: { eventId } },
            _sum: { amount: true },
          }),
          prisma.payment.aggregate({
            where: { status: PaymentStatus.PENDING, registration: { eventId } },
            _sum: { amount: true },
          }),
        ]);
        revenueByEvent.set(eventId, {
          collected: Number(paid._sum.amount ?? 0),
          pending: Number(pending._sum.amount ?? 0),
        });
      })
    );

    const waitlistByEvent = new Map(waitlistGroups.map((g) => [g.eventId, g._count._all]));
    const activeByEvent = new Map(activeGroups.map((g) => [g.eventId, g._count._all]));

    const enriched = events.map((event) => ({
      ...event,
      waitlistCount: waitlistByEvent.get(event.id) ?? 0,
      activeCount: activeByEvent.get(event.id) ?? 0,
      revenueCollected: revenueByEvent.get(event.id)?.collected ?? 0,
      revenuePending: revenueByEvent.get(event.id)?.pending ?? 0,
    }));

    return { events: enriched, total, page, limit };
  }

  static async getEventById(id: string, userId: string, role: Role) {
    const event = await prisma.event.findUnique({
      where: { id },
      include: {
        club: { select: { id: true, name: true } },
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

    if (!event) throw new Error('Event not found.');

    const secretStatuses: EventStatus[] = [EventStatus.DRAFT, EventStatus.PENDING_APPROVAL, EventStatus.REJECTED];
    if (
      secretStatuses.includes(event.status) &&
      role === Role.STUDENT &&
      event.organizerId !== userId
    ) {
      throw new Error('Not authorized to view this event.');
    }

    return event;
  }

  static async assignCoHost(eventId: string, email: string, userId: string, role: Role) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new Error('Event not found.');

    if (event.organizerId !== userId && role !== Role.ADMIN && role !== Role.HOD) {
      throw new Error('Only the event host, HOD, or admin can assign co-hosts.');
    }

    const coHostUser = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!coHostUser) {
      throw new Error('User not found. Ensure they have registered an account.');
    }

    if (coHostUser.role !== Role.FACULTY && coHostUser.role !== Role.HOD) {
      throw new Error('Only faculty members or HODs can be assigned as co-hosts.');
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
    if (!event) throw new Error('Event not found.');

    const deleted = await prisma.event.delete({ where: { id } });
    await logAudit(adminId, 'EVENT_DELETE', 'Event', id, { title: event.title });
    return deleted;
  }

  static async getEventAnalytics(eventId: string, userId: string, role: Role) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new Error('Event not found.');

    const ctx = await getEventManagementContext(eventId, event.clubId, event.organizerId, userId, role);
    if (!ctx.canManage) throw new Error('Not authorized to view analytics for this event.');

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

  static async exportEventCsv(eventId: string, type: 'registrations' | 'attendance', userId: string, role: Role): Promise<string> {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new Error('Event not found.');

    const ctx = await getEventManagementContext(eventId, event.clubId, event.organizerId, userId, role);
    if (!ctx.canManage) throw new Error('Not authorized to export data for this event.');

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

  static async getAnnouncements(eventId: string) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new Error('Event not found.');

    return prisma.eventAnnouncement.findMany({
      where: { eventId },
      orderBy: { createdAt: 'desc' },
    });
  }

  static async postAnnouncement(eventId: string, content: string, userId: string, role: Role) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new Error('Event not found.');

    const ctx = await getEventManagementContext(eventId, event.clubId, event.organizerId, userId, role);
    if (!ctx.canManage) throw new Error('Not authorized to post announcements for this event.');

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
