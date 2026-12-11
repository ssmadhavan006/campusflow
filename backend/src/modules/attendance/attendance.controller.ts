import { Request, Response } from 'express';
import { AttendanceService } from './attendance.service';
import { z } from 'zod';
import { asyncHandler } from '../../utils/errors';

export const AssignVolunteerSchema = z.object({
  body: z.object({
    userId: z.string().uuid('Invalid User ID').optional(),
    email: z.string().email('Invalid email').optional(),
  }),
});

export const ScanAttendanceSchema = z.object({
  body: z.object({
    qrToken: z.string().min(10, 'QR Token is too short'),
    deviceId: z.string().optional(),
  }),
});

export const ManualCheckInSchema = z.object({
  body: z.object({
    eventId: z.string().uuid('Invalid Event ID'),
    identifier: z.string().trim().min(2, 'Enter a roll number or email'),
  }),
});

export const ScanBatchSchema = z.object({
  body: z.object({
    eventId: z.string().uuid('Invalid Event ID'),
    scans: z
      .array(
        z.object({
          clientScanId: z.string().min(8).max(128),
          qrToken: z.string().min(10),
          scannedAt: z.string().refine((val) => !isNaN(Date.parse(val)), { message: 'Invalid scannedAt timestamp' }),
          deviceId: z.string().max(128).optional(),
        })
      )
      .min(1)
      .max(200),
  }),
});

export class AttendanceController {
  static myScannableEvents = asyncHandler(async (req: Request, res: Response) => {
    const events = await AttendanceService.getMyScannableEvents(req.user!.id, req.user!.role);
    return res.status(200).json({ status: 'success', data: { events } });
  });

  static assign = asyncHandler(async (req: Request, res: Response) => {
    const { userId, email } = req.body;
    const volunteer = await AttendanceService.assignVolunteer(
      req.params.eventId,
      { userId, email },
      req.user!.id,
      req.user!.role
    );
    return res.status(201).json({ status: 'success', data: { volunteer } });
  });

  static scan = asyncHandler(async (req: Request, res: Response) => {
    const { qrToken, deviceId } = req.body;
    const attendance = await AttendanceService.scanAttendance(
      qrToken,
      req.user!.id,
      req.user!.role,
      deviceId
    );
    return res.status(201).json({ status: 'success', data: { attendance } });
  });

  static manual = asyncHandler(async (req: Request, res: Response) => {
    const { eventId, identifier } = req.body;
    const attendance = await AttendanceService.manualCheckIn(
      eventId,
      identifier,
      req.user!.id,
      req.user!.role
    );
    return res.status(201).json({ status: 'success', data: { attendance } });
  });

  static scanBatch = asyncHandler(async (req: Request, res: Response) => {
    const { eventId, scans } = req.body;
    const results = await AttendanceService.scanBatch(
      eventId,
      scans,
      req.user!.id,
      req.user!.role
    );
    return res.status(200).json({ status: 'success', data: { results } });
  });

  static getStats = asyncHandler(async (req: Request, res: Response) => {
    const logs = await AttendanceService.getAttendanceStats(
      req.params.eventId,
      req.user!.id,
      req.user!.role
    );
    return res.status(200).json({ status: 'success', data: { attendance: logs } });
  });

  static revoke = asyncHandler(async (req: Request, res: Response) => {
    await AttendanceService.revokeAttendance(req.params.id, req.user!.id, req.user!.role);
    return res.status(200).json({ status: 'success', message: 'Attendance record revoked.' });
  });

  static removeVolunteer = asyncHandler(async (req: Request, res: Response) => {
    await AttendanceService.removeVolunteer(
      req.params.eventId,
      req.params.userId,
      req.user!.id,
      req.user!.role
    );
    return res.status(200).json({ status: 'success', message: 'Volunteer removed.' });
  });
}
