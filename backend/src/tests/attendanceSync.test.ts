import { EventStatus, RegistrationStatus, Role } from '@prisma/client';
import { prisma } from '../config/db';
import { AttendanceService } from '../modules/attendance/attendance.service';
import * as authzModule from '../domain/authz';
import * as auditModule from '../utils/audit';
import * as socketModule from '../realtime/socket';
import { generateQRToken } from '../utils/qr';
import { BadRequestError } from '../utils/errors';

describe('offline attendance batch sync guards', () => {
  const eventId = 'ev-1';
  const eventDate = new Date('2026-12-05T10:00:00.000Z');
  const duration = 120; // ends 12:00 UTC, closesAt 2026-12-06T00:00:00Z

  beforeEach(() => {
    jest.spyOn(authzModule, 'canScanEvent').mockResolvedValue(true);
    jest.spyOn(auditModule, 'logAudit').mockResolvedValue(undefined);
    jest.spyOn(socketModule, 'emitToEvent').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('blocks batch sync once event reaches ATTENDANCE_VERIFIED or OD_GENERATED', async () => {
    jest.spyOn(prisma.event, 'findUnique').mockResolvedValue({
      id: eventId,
      date: eventDate,
      duration,
      status: EventStatus.OD_GENERATED,
      club: { department: 'CSE' },
    } as never);

    await expect(
      AttendanceService.scanBatch(
        eventId,
        [{ clientScanId: 'scan-1234', qrToken: 'tok', scannedAt: eventDate.toISOString() }],
        'vol-1',
        Role.STUDENT
      )
    ).rejects.toThrow(BadRequestError);
  });

  it('accepts overnight sync within 48h grace when scannedAt is inside window and blocks revoked replay', async () => {
    jest.spyOn(prisma.event, 'findUnique').mockResolvedValue({
      id: eventId,
      date: eventDate,
      duration,
      status: EventStatus.COMPLETED,
      club: { department: 'CSE' },
    } as never);

    const qrValid = generateQRToken(eventId, 'reg-ok');
    const qrRevoked = generateQRToken(eventId, 'reg-revoked');
    const syncNow = new Date('2026-12-06T12:00:00.000Z'); // 24h after end (past 12h close, within 48h grace)

    jest.spyOn(prisma.revokedAttendance, 'findFirst')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'rev-1', registrationId: 'reg-revoked' } as never);

    jest.spyOn(prisma.attendance, 'findFirst').mockResolvedValue(null);
    jest.spyOn(prisma.registration, 'findUnique').mockResolvedValue({
      id: 'reg-ok',
      eventId,
      studentId: 'stu-1',
      status: RegistrationStatus.ACTIVE,
    } as never);
    jest.spyOn(prisma.attendance, 'create').mockResolvedValue({
      id: 'att-1',
      volunteer: { name: 'Vol' },
      registration: { student: { name: 'Ada', rollNumber: 'CS1', department: 'CSE' } },
    } as never);

    const results = await AttendanceService.scanBatch(
      eventId,
      [
        { clientScanId: 'cscan-0001', qrToken: qrValid, scannedAt: '2026-12-05T10:30:00.000Z' },
        { clientScanId: 'cscan-0002', qrToken: qrRevoked, scannedAt: '2026-12-05T10:35:00.000Z' },
        { clientScanId: 'cscan-0003', qrToken: qrValid, scannedAt: '2026-12-06T15:00:00.000Z' }, // future skew
      ],
      'vol-1',
      Role.STUDENT,
      syncNow
    );

    expect(results).toEqual([
      { clientScanId: 'cscan-0001', status: 'RECORDED' },
      { clientScanId: 'cscan-0002', status: 'REJECTED', reason: 'Check-in was revoked by an organizer.' },
      { clientScanId: 'cscan-0003', status: 'REJECTED', reason: 'Invalid scan timestamp.' },
    ]);
  });
});
