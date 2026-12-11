import { Request, Response } from 'express';
import { EventsService } from './events.service';
import { z } from 'zod';
import { EventStatus } from '@prisma/client';
import { asyncHandler, BadRequestError } from '../../utils/errors';
import { parsePagination } from '../../utils/pagination';

export const CreateEventSchema = z.object({
  body: z.object({
    title: z.string().min(3, 'Title must be at least 3 characters'),
    description: z.string().min(10, 'Description must be at least 10 characters'),
    date: z.string().refine((val) => !isNaN(Date.parse(val)), {
      message: 'Invalid Date String',
    }),
    registrationDeadline: z
      .string()
      .refine((val) => !isNaN(Date.parse(val)), { message: 'Invalid Registration Deadline' })
      .optional()
      .nullable(),
    duration: z.coerce.number().int().positive('Duration must be positive in minutes'),
    location: z.string().min(2, 'Location details are required'),
    category: z.string().max(48, 'Category is too long').optional().nullable(),
    capacity: z.coerce.number().int().positive('Capacity must be greater than 0'),
    isPaid: z.boolean(),
    price: z.coerce.number().nonnegative('Price cannot be negative').optional(),
    clubId: z.string().uuid('Invalid Club ID'),
    poster: z.string().optional(),
  }),
});

export const UpdateEventSchema = z.object({
  body: z.object({
    title: z.string().min(3).optional(),
    description: z.string().min(10).optional(),
    date: z.string().refine((val) => !isNaN(Date.parse(val)), {
      message: 'Invalid Date String',
    }).optional(),
    registrationDeadline: z
      .string()
      .refine((val) => !isNaN(Date.parse(val)), { message: 'Invalid Registration Deadline' })
      .optional()
      .nullable(),
    duration: z.coerce.number().int().positive().optional(),
    location: z.string().min(2).optional(),
    category: z.string().max(48).optional().nullable(),
    capacity: z.coerce.number().int().positive().optional(),
    isPaid: z.boolean().optional(),
    price: z.coerce.number().nonnegative().optional(),
    poster: z.string().optional(),
  }),
});

export const ApproveEventSchema = z.object({
  body: z.object({
    approved: z.boolean(),
    comments: z.string().max(250).optional(),
  }),
});

export const AddCoHostSchema = z.object({
  body: z.object({
    email: z.string().email('Invalid email address'),
  }),
});

export const PostAnnouncementSchema = z.object({
  body: z.object({
    content: z.string().min(1, 'Announcement content is required').max(2000, 'Announcement is too long'),
  }),
});

export const ChangeStatusSchema = z.object({
  body: z.object({
    status: z.nativeEnum(EventStatus),
  }),
});

export class EventsController {
  static create = asyncHandler(async (req: Request, res: Response) => {
    const event = await EventsService.createEvent({
      ...req.body,
      date: new Date(req.body.date),
      registrationDeadline: req.body.registrationDeadline ? new Date(req.body.registrationDeadline) : null,
      organizerId: req.user!.id,
    });

    return res.status(201).json({ status: 'success', data: { event } });
  });

  static update = asyncHandler(async (req: Request, res: Response) => {
    const data = { ...req.body };
    if (data.date) data.date = new Date(data.date);
    if (data.registrationDeadline) data.registrationDeadline = new Date(data.registrationDeadline);

    const event = await EventsService.updateEvent(req.params.id, req.user!.id, req.user!.role, data);
    return res.status(200).json({ status: 'success', data: { event } });
  });

  static submit = asyncHandler(async (req: Request, res: Response) => {
    const event = await EventsService.submitForApproval(req.params.id, req.user!.id, req.user!.role);
    return res.status(200).json({ status: 'success', data: { event } });
  });

  static approve = asyncHandler(async (req: Request, res: Response) => {
    const { approved, comments } = req.body;
    const event = await EventsService.reviewEvent(
      req.params.id,
      req.user!.id,
      req.user!.role,
      approved,
      comments
    );
    return res.status(200).json({ status: 'success', data: { event } });
  });

  static addCoHost = asyncHandler(async (req: Request, res: Response) => {
    const coHost = await EventsService.assignCoHost(
      req.params.id,
      req.body.email,
      req.user!.id,
      req.user!.role
    );
    return res.status(200).json({ status: 'success', data: { coHost } });
  });

  static changeStatus = asyncHandler(async (req: Request, res: Response) => {
    const event = await EventsService.updateStatus(
      req.params.id,
      req.user!.id,
      req.user!.role,
      req.body.status as EventStatus
    );
    return res.status(200).json({ status: 'success', data: { event } });
  });

  static getPublic = asyncHandler(async (_req: Request, res: Response) => {
    const events = await EventsService.getPublicUpcoming();
    return res.status(200).json({ status: 'success', data: { events } });
  });

  static exportIcs = asyncHandler(async (req: Request, res: Response) => {
    const ics = await EventsService.getEventIcs(req.params.id, req.user!.id, req.user!.role);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="event_${req.params.id}.ics"`);
    return res.status(200).send(ics);
  });

  static getAll = asyncHandler(async (req: Request, res: Response) => {
    const { page, limit } = parsePagination(req.query, { defaultLimit: 10, maxLimit: 100 });
    const rawStatus = typeof req.query.status === 'string' ? req.query.status : undefined;
    const validStatusSet = new Set<string>(Object.values(EventStatus));
    const statuses = rawStatus
      ? (rawStatus
          .split(',')
          .map((s) => s.trim())
          .filter((s) => validStatusSet.has(s)) as EventStatus[])
      : undefined;
    const result = await EventsService.getEvents({
      statuses,
      clubId: req.query.clubId as string | undefined,
      role: req.user?.role,
      userId: req.user?.id,
      onlyManage: req.query.onlyManage === 'true',
      page,
      limit,
      search: req.query.search as string | undefined,
      feeType: req.query.feeType as 'FREE' | 'PAID' | undefined,
      dateFrom: req.query.dateFrom as string | undefined,
      dateTo: req.query.dateTo as string | undefined,
      availableOnly: req.query.availableOnly === 'true',
    });

    return res.status(200).json({
      status: 'success',
      data: { events: result.events, total: result.total, page: result.page },
    });
  });

  static getOne = asyncHandler(async (req: Request, res: Response) => {
    const event = await EventsService.getEventById(req.params.id, req.user!.id, req.user!.role);
    return res.status(200).json({ status: 'success', data: { event } });
  });

  static delete = asyncHandler(async (req: Request, res: Response) => {
    await EventsService.deleteEvent(req.params.id, req.user!.id);
    return res.status(200).json({ status: 'success', message: 'Event successfully removed.' });
  });

  static getAnalytics = asyncHandler(async (req: Request, res: Response) => {
    const analytics = await EventsService.getEventAnalytics(req.params.id, req.user!.id, req.user!.role);
    return res.status(200).json({ status: 'success', data: { analytics } });
  });

  static exportCsv = asyncHandler(async (req: Request, res: Response) => {
    const type = req.params.type;
    if (type !== 'registrations' && type !== 'attendance') {
      throw new BadRequestError('Export type must be "registrations" or "attendance".');
    }
    const csv = await EventsService.exportEventCsv(req.params.id, type, req.user!.id, req.user!.role);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=event_${req.params.id}_${type}.csv`);
    return res.status(200).send(csv);
  });

  static getAnnouncements = asyncHandler(async (req: Request, res: Response) => {
    const announcements = await EventsService.getAnnouncements(
      req.params.id,
      req.user!.id,
      req.user!.role
    );
    return res.status(200).json({ status: 'success', data: { announcements } });
  });

  static postAnnouncement = asyncHandler(async (req: Request, res: Response) => {
    const announcement = await EventsService.postAnnouncement(
      req.params.id,
      req.body.content,
      req.user!.id,
      req.user!.role
    );
    return res.status(201).json({ status: 'success', data: { announcement } });
  });
}
