import { prisma } from '../../config/db';
import { RegistrationStatus, PaymentStatus, Role, Prisma } from '@prisma/client';
import crypto from 'crypto';
import { generateQRToken } from '../../utils/qr';
import { logAudit } from '../../utils/audit';
import { notifyUser } from '../../utils/notify';
import { assertCanManageEvent, assertCanManageODs, canManageEvent } from '../../domain/authz';
import { emitToEvent } from '../../realtime/socket';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';

export class RegistrationsService {
  /**
   * Releases a held seat and promotes the oldest waitlisted student inside the same
   * transaction so the Event row lock serializes promotion against new registrations.
   */
  private static async releaseSeatAndPromoteNext(
    tx: Prisma.TransactionClient,
    eventId: string,
    isPaid: boolean,
    price: Prisma.Decimal | number
  ) {
    await tx.event.update({
      where: { id: eventId },
      data: { remainingSeats: { increment: 1 } },
    });

    const candidate = await tx.registration.findFirst({
      where: { eventId, status: RegistrationStatus.WAITLISTED },
      orderBy: { createdAt: 'asc' },
    });
    if (!candidate) return null;

    const newStatus = isPaid ? RegistrationStatus.PENDING : RegistrationStatus.ACTIVE;

    const { count } = await tx.registration.updateMany({
      where: { id: candidate.id, status: RegistrationStatus.WAITLISTED },
      data: { status: newStatus },
    });
    if (count === 0) return null;

    await tx.event.update({
      where: { id: eventId },
      data: { remainingSeats: { decrement: 1 } },
    });

    if (isPaid) {
      await tx.payment.create({
        data: { registrationId: candidate.id, amount: price, status: PaymentStatus.PENDING },
      });
    }

    return candidate;
  }

  private static async notifyPromotedStudent(studentId: string, eventTitle: string, isPaid: boolean) {
    await notifyUser(
      studentId,
      'You have been moved off the waitlist!',
      `A seat opened up for "${eventTitle}" and you have been promoted from the waitlist. ${
        isPaid ? 'Please complete payment to confirm your spot.' : 'Your registration is now active.'
      }`,
      { email: true }
    );
  }

  /**
   * Releases unpaid holds so abandoned seats do not starve the waitlist.
   * Excludes registrations that already submitted a payment reference (waiting on organizer review).
   */
  static async expireStalePending(olderThanMs: number) {
    const cutoff = new Date(Date.now() - olderThanMs);
    const stale = await prisma.registration.findMany({
      where: {
        status: RegistrationStatus.PENDING,
        // Measure from updatedAt because waitlisted students begin holding a seat on promotion.
        updatedAt: { lt: cutoff },
        OR: [{ payment: null }, { payment: { reference: null } }],
      },
      include: { event: true },
    });

    let expiredCount = 0;
    for (const registration of stale) {
      try {
        const promoted = await prisma.$transaction(async (tx) => {
          const { count } = await tx.registration.updateMany({
            where: { id: registration.id, status: RegistrationStatus.PENDING },
            data: { status: RegistrationStatus.CANCELLED },
          });
          if (count === 0) return null;

          await tx.payment.updateMany({
            where: { registrationId: registration.id, status: PaymentStatus.PENDING },
            data: { status: PaymentStatus.FAILED },
          });

          return this.releaseSeatAndPromoteNext(
            tx,
            registration.eventId,
            registration.event.isPaid,
            registration.event.price
          );
        });

        expiredCount++;
        await logAudit(null, 'REGISTRATION_EXPIRE_STALE_PENDING', 'Registration', registration.id, {
          eventId: registration.eventId,
        });

        await notifyUser(
          registration.studentId,
          'Registration expired',
          `Your seat for "${registration.event.title}" was released because payment was not submitted in time. You can register again if seats are still available.`,
          { email: true }
        );

        if (promoted) {
          await this.notifyPromotedStudent(
            promoted.studentId,
            registration.event.title,
            registration.event.isPaid
          );
        }

        emitToEvent(registration.eventId, 'registration:update', { eventId: registration.eventId });
      } catch (err) {
        console.error(`[EXPIRE_STALE_PENDING_ERROR] Failed to expire registration ${registration.id}:`, err);
      }
    }

    return expiredCount;
  }

  static async registerForEvent(eventId: string, studentId: string) {
    const registrationId = crypto.randomUUID();
    const qrToken = generateQRToken(eventId, registrationId);

    const { registration, eventTitle, eventPrice } = await prisma.$transaction(async (tx) => {
      const events = await tx.$queryRaw<
        {
          id: string;
          title: string;
          date: Date;
          registrationDeadline: Date | null;
          status: string;
          capacity: number;
          remainingSeats: number;
          isPaid: boolean;
          price: Prisma.Decimal;
        }[]
      >`
        SELECT id, title, date, "registrationDeadline", status, capacity, "remainingSeats", "isPaid", price
        FROM "Event"
        WHERE id = ${eventId}
        FOR UPDATE
      `;

      if (!events || events.length === 0) {
        throw new NotFoundError('Event not found.');
      }
      const event = events[0];

      if (event.status !== 'APPROVED') {
        throw new BadRequestError('Registrations are not open for this event.');
      }

      if (event.registrationDeadline && new Date(event.registrationDeadline).getTime() <= Date.now()) {
        throw new BadRequestError('Registration deadline has passed for this event.');
      }

      // Guard the window between scheduled start and the lifecycle sweep catching up.
      if (new Date(event.date).getTime() <= Date.now()) {
        throw new BadRequestError('Registrations are closed. This event has already started.');
      }

      const existing = await tx.registration.findUnique({
        where: {
          eventId_studentId: { eventId, studentId },
        },
        include: { attendance: { select: { id: true } } },
      });

      if (existing && existing.status !== RegistrationStatus.CANCELLED) {
        throw new ConflictError('You are already registered for this event.');
      }
      if (existing?.attendance) {
        throw new ConflictError('Attendance has already been recorded for your registration.');
      }

      let status: RegistrationStatus = RegistrationStatus.ACTIVE;

      if (event.remainingSeats <= 0) {
        status = RegistrationStatus.WAITLISTED;
      } else {
        await tx.event.update({
          where: { id: eventId },
          data: { remainingSeats: { decrement: 1 } },
        });
        if (event.isPaid) {
          status = RegistrationStatus.PENDING;
        }
      }

      const newReg = existing
        ? await tx.registration.update({
            where: { id: existing.id },
            data: { status, qrToken },
          })
        : await tx.registration.create({
            data: {
              id: registrationId,
              eventId,
              studentId,
              qrToken,
              status,
            },
          });

      if (event.isPaid && status === RegistrationStatus.PENDING) {
        await tx.payment.upsert({
          where: { registrationId: newReg.id },
          create: {
            registrationId: newReg.id,
            amount: event.price,
            status: PaymentStatus.PENDING,
          },
          update: {
            amount: event.price,
            status: PaymentStatus.PENDING,
            reference: null,
          },
        });
      } else if (existing) {
        await tx.payment.deleteMany({
          where: { registrationId: existing.id, status: PaymentStatus.FAILED },
        });
      }

      return { registration: newReg, eventTitle: event.title, eventPrice: event.price };
    });

    await logAudit(studentId, 'EVENT_REGISTER', 'Registration', registration.id, {
      eventId,
      status: registration.status,
    });

    if (registration.status === RegistrationStatus.ACTIVE) {
      await notifyUser(
        studentId,
        'You are registered',
        `Your seat for "${eventTitle}" is confirmed. Your ticket QR code is available under My Registrations.`,
        { email: true }
      );
    } else if (registration.status === RegistrationStatus.PENDING) {
      await notifyUser(
        studentId,
        'Payment required to confirm your seat',
        `Your seat for "${eventTitle}" is held pending payment of ${eventPrice}. Submit your transaction reference from My Registrations — unpaid holds are released automatically.`,
        { email: true }
      );
    } else {
      await notifyUser(
        studentId,
        'You are on the waitlist',
        `"${eventTitle}" is full, so you have been added to the waitlist. We will notify you the moment a seat opens up.`,
        { email: true }
      );
    }

    emitToEvent(eventId, 'registration:update', { eventId });

    return registration;
  }

  /**
   * Records a student's UPI/bank transaction reference without marking payment PAID;
   * manual organizer verification is required to confirm the seat.
   */
  static async submitPaymentReference(registrationId: string, studentId: string, reference: string) {
    const trimmed = reference.trim();

    const { updated, eventId, eventTitle, organizerId } = await prisma.$transaction(async (tx) => {
      // Lock the Registration row so expireStalePending/cancelRegistration cannot cancel it mid-submit.
      await tx.$queryRaw`SELECT id FROM "Registration" WHERE id = ${registrationId} FOR UPDATE`;

      const registration = await tx.registration.findUnique({
        where: { id: registrationId },
        include: { event: { select: { id: true, title: true, organizerId: true, clubId: true } }, payment: true },
      });

      if (!registration) throw new NotFoundError('Registration not found.');
      if (registration.studentId !== studentId) {
        throw new ForbiddenError('Not authorized to submit a payment reference for this registration.');
      }
      if (!registration.payment) {
        throw new BadRequestError('This registration has no payment due.');
      }
      if (registration.payment.status === PaymentStatus.PAID) {
        throw new ConflictError('This payment has already been approved.');
      }
      if (registration.status === RegistrationStatus.CANCELLED) {
        throw new BadRequestError('This registration has been cancelled and can no longer be paid for.');
      }
      if (registration.status === RegistrationStatus.WAITLISTED) {
        throw new BadRequestError('You are on the waitlist. Payment is only required once a seat opens up.');
      }

      const clash = await tx.payment.findFirst({
        where: { reference: trimmed, NOT: { registrationId } },
      });
      if (clash) {
        throw new ConflictError('That transaction reference has already been submitted for another registration.');
      }

      const payment = await tx.payment.update({
        where: { registrationId },
        data: { reference: trimmed, status: PaymentStatus.PENDING },
      });

      return {
        updated: payment,
        eventId: registration.eventId,
        eventTitle: registration.event.title,
        organizerId: registration.event.organizerId,
      };
    });

    await logAudit(studentId, 'PAYMENT_REFERENCE_SUBMIT', 'Payment', updated.id, {
      registrationId,
      eventId,
    });

    await notifyUser(
      organizerId,
      'Payment awaiting verification',
      `A student submitted a payment reference for "${eventTitle}". Review it in the registrants list.`
    );

    emitToEvent(eventId, 'registration:update', { eventId });

    return updated;
  }

  static async verifyPayment(
    registrationId: string,
    reference: string,
    status: 'PAID' | 'FAILED',
    userId: string,
    role: Role
  ) {
    const registration = await prisma.registration.findUnique({
      where: { id: registrationId },
      include: { event: true, payment: true },
    });

    if (!registration) throw new NotFoundError('Registration not found.');
    if (!registration.payment) throw new NotFoundError('No payment record found for this registration.');

    await assertCanManageEvent(registration.event, userId, role, 'Not authorized to verify this payment.');

    let promoted: { studentId: string } | null = null;

    const updated = await prisma.$transaction(async (tx) => {
      const { count: paymentUpdated } = await tx.payment.updateMany({
        where: { registrationId, status: PaymentStatus.PENDING },
        data: { status, reference },
      });
      if (paymentUpdated === 0) {
        throw new ConflictError('Payment has already been processed.');
      }

      const targetRegStatus =
        status === PaymentStatus.PAID ? RegistrationStatus.ACTIVE : RegistrationStatus.CANCELLED;
      const { count: regUpdated } = await tx.registration.updateMany({
        where: { id: registrationId, status: { not: RegistrationStatus.CANCELLED } },
        data: { status: targetRegStatus },
      });
      if (regUpdated === 0) {
        throw new ConflictError('Registration has already been cancelled.');
      }

      if (status === PaymentStatus.FAILED) {
        promoted = await this.releaseSeatAndPromoteNext(
          tx,
          registration.eventId,
          registration.event.isPaid,
          registration.event.price
        );
      }

      return tx.registration.findUniqueOrThrow({
        where: { id: registrationId },
        include: { event: true, payment: true },
      });
    });

    await logAudit(userId, `PAYMENT_${status}`, 'Payment', registration.payment.id, {
      registrationId,
      reference,
    });

    if (status === PaymentStatus.PAID) {
      await notifyUser(
        registration.studentId,
        'Payment approved',
        `Your payment for "${registration.event.title}" has been approved and your seat is confirmed. Your ticket QR code is ready under My Registrations.`,
        { email: true }
      );
    } else {
      await notifyUser(
        registration.studentId,
        'Payment could not be verified',
        `Your payment reference for "${registration.event.title}" was not accepted, so your registration has been cancelled and the seat released. Contact the organiser if you believe this is a mistake.`,
        { email: true }
      );
    }

    if (promoted) {
      await this.notifyPromotedStudent(
        (promoted as { studentId: string }).studentId,
        registration.event.title,
        registration.event.isPaid
      );
    }

    emitToEvent(registration.eventId, 'registration:update', { eventId: registration.eventId });

    return updated;
  }

  static async cancelRegistration(registrationId: string, userId: string, role: Role) {
    const registration = await prisma.registration.findUnique({
      where: { id: registrationId },
      include: { event: true },
    });

    if (!registration) throw new NotFoundError('Registration not found.');

    const isOwner = registration.studentId === userId;
    if (!isOwner && !(await canManageEvent(registration.event, userId, role))) {
      throw new ForbiddenError('Not authorized to cancel this registration.');
    }

    let promoted: { studentId: string } | null = null;

    const cancelled = await prisma.$transaction(async (tx) => {
      const { count: releasedCount } = await tx.registration.updateMany({
        where: {
          id: registrationId,
          status: { in: [RegistrationStatus.ACTIVE, RegistrationStatus.PENDING] },
        },
        data: { status: RegistrationStatus.CANCELLED },
      });

      if (releasedCount > 0) {
        await tx.payment.updateMany({
          where: { registrationId, status: PaymentStatus.PENDING },
          data: { status: PaymentStatus.FAILED },
        });
        promoted = await this.releaseSeatAndPromoteNext(
          tx,
          registration.eventId,
          registration.event.isPaid,
          registration.event.price
        );
      } else {
        const { count: waitlistCount } = await tx.registration.updateMany({
          where: { id: registrationId, status: RegistrationStatus.WAITLISTED },
          data: { status: RegistrationStatus.CANCELLED },
        });
        if (waitlistCount === 0) {
          throw new BadRequestError('Registration is already cancelled.');
        }
      }

      return tx.registration.findUniqueOrThrow({ where: { id: registrationId } });
    });

    await logAudit(userId, 'REGISTRATION_CANCEL', 'Registration', registrationId, {
      eventId: registration.eventId,
    });

    if (promoted) {
      await this.notifyPromotedStudent(
        (promoted as { studentId: string }).studentId,
        registration.event.title,
        registration.event.isPaid
      );
    }

    emitToEvent(registration.eventId, 'registration:update', { eventId: registration.eventId });

    return cancelled;
  }

  static async getRegistrationsByEvent(eventId: string, userId: string, role: Role) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundError('Event not found.');

    await assertCanManageODs(event, userId, role, 'Not authorized to view registrants for this event.');

    return prisma.registration.findMany({
      where: { eventId },
      include: {
        student: { select: { id: true, name: true, email: true, rollNumber: true, department: true } },
        payment: true,
        attendance: true,
        odLetter: true,
      },
    });
  }

  static async getMyRegistrations(studentId: string, page: number = 1, limit: number = 10) {
    const skip = (page - 1) * limit;
    const [registrations, total] = await Promise.all([
      prisma.registration.findMany({
        where: { studentId },
        include: {
          event: {
            include: {
              club: { select: { name: true } },
              organizer: { select: { name: true } },
            },
          },
          payment: true,
          attendance: true,
          odLetter: true,
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.registration.count({ where: { studentId } }),
    ]);
    return { registrations, total, page };
  }
}
