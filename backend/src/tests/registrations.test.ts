import { EventStatus, PaymentStatus, RegistrationStatus, Role } from '@prisma/client';
import { prisma } from '../config/db';
import { AuthService } from '../modules/auth/auth.service';
import { RegistrationsService } from '../modules/registrations/registrations.service';
import * as auditModule from '../utils/audit';
import * as notifyModule from '../utils/notify';
import * as socketModule from '../realtime/socket';
import { BadRequestError, ConflictError } from '../utils/errors';

describe('registration concurrency guards and auth signup defaults', () => {
  beforeEach(() => {
    jest.spyOn(auditModule, 'logAudit').mockResolvedValue(undefined);
    jest.spyOn(notifyModule, 'notifyUser').mockResolvedValue({} as never);
    jest.spyOn(socketModule, 'emitToEvent').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('register forces STUDENT role and normalizes email case', async () => {
    jest.spyOn(prisma.user, 'findFirst').mockResolvedValue(null);
    const createSpy = jest.spyOn(prisma.user, 'create').mockResolvedValue({
      id: 'u-1',
      email: 'student@campusflow.local',
      name: 'Ada',
      role: Role.STUDENT,
      class: null,
      section: null,
    } as never);

    const user = await AuthService.register({
      email: 'Student@CampusFlow.Local',
      passwordHash: 'secret123',
      name: 'Ada',
    });

    expect(user.role).toBe(Role.STUDENT);
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'student@campusflow.local',
          role: Role.STUDENT,
        }),
      })
    );
  });

  it('allows re-registering when the previous registration is CANCELLED', async () => {
    const mockTx = {
      $queryRaw: jest.fn().mockResolvedValue([
        {
          id: 'ev-1',
          title: 'Tech Talk',
          date: new Date(Date.now() + 3600_000),
          status: EventStatus.APPROVED,
          capacity: 10,
          remainingSeats: 3,
          isPaid: true,
          price: 100,
        },
      ]),
      registration: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'reg-1',
          status: RegistrationStatus.CANCELLED,
          attendance: null,
        }),
        update: jest.fn().mockResolvedValue({
          id: 'reg-1',
          status: RegistrationStatus.PENDING,
        }),
      },
      event: { update: jest.fn().mockResolvedValue({}) },
      payment: { upsert: jest.fn().mockResolvedValue({}) },
    };

    jest.spyOn(prisma, '$transaction').mockImplementation(((fn: (tx: unknown) => Promise<unknown>) =>
      fn(mockTx)) as never);

    const reg = await RegistrationsService.registerForEvent('ev-1', 'stu-1');

    expect(reg.status).toBe(RegistrationStatus.PENDING);
    expect(mockTx.registration.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'reg-1' } })
    );
    expect(mockTx.payment.upsert).toHaveBeenCalled();
  });

  it('blocks double seat release when cancelRegistration runs concurrently', async () => {
    jest.spyOn(prisma.registration, 'findUnique').mockResolvedValue({
      id: 'reg-1',
      eventId: 'ev-1',
      studentId: 'stu-1',
      status: RegistrationStatus.ACTIVE,
      event: { id: 'ev-1', title: 'Tech Talk', isPaid: false, price: 0, clubId: 'c-1', organizerId: 'org-1' },
    } as never);

    const releaseSpy = jest.fn();
    const mockTx = {
      registration: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findUniqueOrThrow: jest.fn(),
      },
      payment: { updateMany: jest.fn() },
      event: { update: releaseSpy },
    };

    jest.spyOn(prisma, '$transaction').mockImplementation(((fn: (tx: unknown) => Promise<unknown>) =>
      fn(mockTx)) as never);

    await expect(RegistrationsService.cancelRegistration('reg-1', 'stu-1', Role.STUDENT)).rejects.toThrow(
      BadRequestError
    );
    expect(releaseSpy).not.toHaveBeenCalled();
  });

  it('rejects duplicate FAILED payment verification instead of releasing a second seat', async () => {
    jest.spyOn(prisma.registration, 'findUnique').mockResolvedValue({
      id: 'reg-1',
      eventId: 'ev-1',
      studentId: 'stu-1',
      status: RegistrationStatus.PENDING,
      event: { id: 'ev-1', title: 'Paid Event', isPaid: true, price: 100, clubId: 'c-1', organizerId: 'org-1' },
      payment: { id: 'pay-1', status: PaymentStatus.PENDING },
    } as never);

    const mockTx = {
      payment: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      registration: { updateMany: jest.fn() },
    };

    jest.spyOn(prisma, '$transaction').mockImplementation(((fn: (tx: unknown) => Promise<unknown>) =>
      fn(mockTx)) as never);

    await expect(
      RegistrationsService.verifyPayment('reg-1', 'TXN12345', 'FAILED', 'org-1', Role.FACULTY)
    ).rejects.toThrow(ConflictError);
    expect(mockTx.registration.updateMany).not.toHaveBeenCalled();
  });
});
