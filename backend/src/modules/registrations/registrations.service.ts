import { prisma } from '../../config/db';
import { RegistrationStatus, PaymentStatus, Role, Prisma } from '@prisma/client';
import crypto from 'crypto';
import { generateQRToken } from '../../utils/qr';
import { logAudit } from '../../utils/audit';
import { notifyUser } from '../../utils/notify';

export class RegistrationsService {
  /**
   * Promotes the oldest waitlisted registration for an event into the seat that was
   * just freed up (by a cancellation, a rejected payment, or a stale-PENDING expiry).
   * Must be called from within the same transaction that freed the seat, so the
   * Event row's lock serializes this against a concurrent new registration attempt.
   */
  private static async promoteNextWaitlisted(
    tx: Prisma.TransactionClient,
    eventId: string,
    isPaid: boolean,
    price: Prisma.Decimal | number
  ) {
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

  /**
   * Releases seats held by students who never paid, so an unpaid hold cannot starve the
   * waitlist. Runs on the sweep in jobs/scheduler.ts.
   *
   * Critically, a registration whose student HAS submitted a transaction reference is
   * excluded — that seat is not abandoned, it is waiting on a human to approve it, and
   * expiring it would cancel a student who actually paid. Those sit as PENDING with a
   * reference until an organizer approves or rejects them.
   */
  static async expireStalePending(olderThanMs: number) {
    const cutoff = new Date(Date.now() - olderThanMs);
    const stale = await prisma.registration.findMany({
      where: {
        status: RegistrationStatus.PENDING,
        // updatedAt, not createdAt: a student promoted off the waitlist registered long
        // ago but only started holding a seat at the moment of promotion. Measuring from
        // createdAt would expire them on the very next sweep.
        updatedAt: { lt: cutoff },
        // Only genuinely abandoned holds: no payment row at all, or one where the
        // student never submitted a reference.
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

          await tx.event.update({
            where: { id: registration.eventId },
            data: { remainingSeats: { increment: 1 } },
          });

          return this.promoteNextWaitlisted(tx, registration.eventId, registration.event.isPaid, registration.event.price);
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
          await notifyUser(
            promoted.studentId,
            'You have been moved off the waitlist!',
            `A seat opened up for "${registration.event.title}" and you have been promoted from the waitlist. ${registration.event.isPaid ? 'Please complete payment to confirm your spot.' : 'Your registration is now active.'}`,
            { email: true }
          );
        }
      } catch (err) {
        console.error(`[EXPIRE_STALE_PENDING_ERROR] Failed to expire registration ${registration.id}:`, err);
      }
    }

    return expiredCount;
  }

  static async registerForEvent(eventId: string, studentId: string) {
    const registrationId = crypto.randomUUID();
    const qrToken = generateQRToken(eventId, registrationId);

    const registration = await prisma.$transaction(async (tx) => {
      const events = await tx.$queryRaw<any[]>`
        SELECT id, title, date, status, capacity, "remainingSeats", "isPaid", price
        FROM "Event"
        WHERE id = ${eventId}
        FOR UPDATE
      `;

      if (!events || events.length === 0) {
        throw new Error('Event not found.');
      }
      const event = events[0];

      if (event.status !== 'APPROVED') {
        throw new Error('Registrations are not open for this event.');
      }

      // An event in the past is not registrable, whatever its stored status says.
      // Statuses are advanced by a sweep (jobs/scheduler.ts) and by organizers, so
      // this guards the window between the event starting and its status catching up.
      if (new Date(event.date).getTime() <= Date.now()) {
        throw new Error('Registrations are closed. This event has already started.');
      }

      const existing = await tx.registration.findUnique({
        where: {
          eventId_studentId: { eventId, studentId },
        },
      });

      if (existing) {
        throw new Error('You are already registered for this event.');
      }

      let status: RegistrationStatus = RegistrationStatus.ACTIVE;

      if (event.remainingSeats <= 0) {
        status = RegistrationStatus.WAITLISTED;
      } else {
        await tx.event.update({
          where: { id: eventId },
          data: { remainingSeats: { decrement: 1 } },
        });
      }

      if (event.isPaid && status === RegistrationStatus.ACTIVE) {
        status = RegistrationStatus.PENDING;
      }

      const newReg = await tx.registration.create({
        data: {
          id: registrationId,
          eventId,
          studentId,
          qrToken,
          status,
        },
      });

      if (event.isPaid && status === RegistrationStatus.PENDING) {
        await tx.payment.create({
          data: {
            registrationId: newReg.id,
            amount: event.price,
            status: PaymentStatus.PENDING,
          },
        });
      }

      return newReg;
    });

    await logAudit(studentId, 'EVENT_REGISTER', 'Registration', registration.id, {
      eventId,
      status: registration.status,
    });

    const event = await prisma.event.findUnique({
      where: { id: eventId },
      select: { title: true, price: true },
    });
    const eventTitle = event?.title ?? 'the event';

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
        `Your seat for "${eventTitle}" is held pending payment of ${event?.price ?? ''}. Submit your transaction reference from My Registrations — unpaid holds are released automatically.`,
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

    return registration;
  }

  /**
   * A student submits the bank/UPI transaction reference for their own held seat.
   * This deliberately does NOT mark the payment PAID — it only records what the student
   * claims to have paid, and hands it to an organizer to approve or reject. Students
   * can never self-verify, which is the whole point of the manual-verification design.
   */
  static async submitPaymentReference(registrationId: string, studentId: string, reference: string) {
    const registration = await prisma.registration.findUnique({
      where: { id: registrationId },
      include: { event: { select: { id: true, title: true, organizerId: true, clubId: true } }, payment: true },
    });

    if (!registration) throw new Error('Registration not found.');
    if (registration.studentId !== studentId) {
      throw new Error('Not authorized to submit a payment reference for this registration.');
    }
    if (!registration.payment) {
      throw new Error('This registration has no payment due.');
    }
    if (registration.payment.status === PaymentStatus.PAID) {
      throw new Error('This payment has already been approved.');
    }
    if (registration.status === RegistrationStatus.CANCELLED) {
      throw new Error('This registration has been cancelled and can no longer be paid for.');
    }
    if (registration.status === RegistrationStatus.WAITLISTED) {
      throw new Error('You are on the waitlist. Payment is only required once a seat opens up.');
    }

    const trimmed = reference.trim();

    // Payment.reference is globally unique — surface the clash as a clear message
    // rather than a raw Prisma constraint error.
    const clash = await prisma.payment.findFirst({
      where: { reference: trimmed, NOT: { registrationId } },
    });
    if (clash) {
      throw new Error('That transaction reference has already been submitted for another registration.');
    }

    const updated = await prisma.payment.update({
      where: { registrationId },
      data: { reference: trimmed, status: PaymentStatus.PENDING },
    });

    await logAudit(studentId, 'PAYMENT_REFERENCE_SUBMIT', 'Payment', updated.id, {
      registrationId,
      eventId: registration.eventId,
    });

    // Tell whoever has to action it that there is something in the queue.
    await notifyUser(
      registration.event.organizerId,
      'Payment awaiting verification',
      `A student submitted a payment reference for "${registration.event.title}". Review it in the registrants list.`
    );

    return updated;
  }

  static async verifyPayment(registrationId: string, reference: string, status: PaymentStatus, userId: string, role: Role) {
    const registration = await prisma.registration.findUnique({
      where: { id: registrationId },
      include: { event: true, payment: true },
    });

    if (!registration) throw new Error('Registration not found.');
    if (!registration.payment) throw new Error('No payment record found for this registration.');

    const club = await prisma.club.findUnique({ where: { id: registration.event.clubId } });
    const isCoordinator = club?.createdById === userId;
    const isCoHost = await prisma.eventCoHost.findUnique({
      where: { eventId_userId: { eventId: registration.eventId, userId } }
    }) !== null;

    if (
      registration.event.organizerId !== userId &&
      !isCoHost &&
      !isCoordinator &&
      role !== Role.ADMIN
    ) {
      throw new Error('Not authorized to verify this payment.');
    }

    let promoted: { studentId: string } | null = null;

    const updated = await prisma.$transaction(async (tx) => {
      const currentPayment = await tx.payment.findUnique({ where: { registrationId } });
      if (!currentPayment) throw new Error('No payment record found for this registration.');
      if (currentPayment.status === PaymentStatus.PAID) {
        throw new Error('Payment has already been processed.');
      }

      await tx.payment.update({
        where: { registrationId },
        data: {
          status,
          reference,
        },
      });

      let updatedReg;
      if (status === PaymentStatus.PAID) {
        updatedReg = await tx.registration.update({
          where: { id: registrationId },
          data: { status: RegistrationStatus.ACTIVE },
          include: { event: true, payment: true },
        });
      } else {
        updatedReg = await tx.registration.update({
          where: { id: registrationId },
          data: { status: RegistrationStatus.CANCELLED },
          include: { event: true, payment: true },
        });

        await tx.event.update({
          where: { id: registration.eventId },
          data: { remainingSeats: { increment: 1 } },
        });

        promoted = await this.promoteNextWaitlisted(tx, registration.eventId, registration.event.isPaid, registration.event.price);
      }

      return updatedReg;
    });

    await logAudit(userId, `PAYMENT_${status}`, 'Payment', registration.payment!.id, {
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
      await notifyUser(
        (promoted as { studentId: string }).studentId,
        'You have been moved off the waitlist!',
        `A seat opened up for "${registration.event.title}" and you have been promoted from the waitlist. ${registration.event.isPaid ? 'Please complete payment to confirm your spot.' : 'Your registration is now active.'}`,
        { email: true }
      );
    }

    return updated;
  }

  static async cancelRegistration(registrationId: string, userId: string, role: Role) {
    const registration = await prisma.registration.findUnique({
      where: { id: registrationId },
      include: { event: true },
    });

    if (!registration) throw new Error('Registration not found.');

    const club = await prisma.club.findUnique({ where: { id: registration.event.clubId } });
    const isCoordinator = club?.createdById === userId;

    if (
      registration.studentId !== userId &&
      registration.event.organizerId !== userId &&
      !isCoordinator &&
      role !== Role.ADMIN
    ) {
      throw new Error('Not authorized to cancel this registration.');
    }

    if (registration.status === RegistrationStatus.CANCELLED) {
      throw new Error('Registration is already cancelled.');
    }

    let promoted: { studentId: string } | null = null;

    const cancelled = await prisma.$transaction(async (tx) => {
      const updated = await tx.registration.update({
        where: { id: registrationId },
        data: { status: RegistrationStatus.CANCELLED },
      });

      if (registration.status === RegistrationStatus.ACTIVE || registration.status === RegistrationStatus.PENDING) {
        await tx.event.update({
          where: { id: registration.eventId },
          data: { remainingSeats: { increment: 1 } },
        });

        promoted = await this.promoteNextWaitlisted(tx, registration.eventId, registration.event.isPaid, registration.event.price);
      }

      return updated;
    });

    await logAudit(userId, 'REGISTRATION_CANCEL', 'Registration', registrationId, { eventId: registration.eventId });

    if (promoted) {
      await notifyUser(
        (promoted as { studentId: string }).studentId,
        'You have been moved off the waitlist!',
        `A seat opened up for "${registration.event.title}" and you have been promoted from the waitlist. ${registration.event.isPaid ? 'Please complete payment to confirm your spot.' : 'Your registration is now active.'}`,
        { email: true }
      );
    }

    return cancelled;
  }

  static async getRegistrationsByEvent(eventId: string, userId: string, role: Role) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new Error('Event not found.');

    const club = await prisma.club.findUnique({ where: { id: event.clubId } });
    const isCoordinator = club?.createdById === userId;

    const membership = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId: event.clubId, userId } }
    });
    const isLeader = membership?.role === 'HOD' || membership?.role === 'FACULTY';

    const isCoHost = await prisma.eventCoHost.findUnique({
      where: { eventId_userId: { eventId, userId } }
    }) !== null;

    if (
      event.organizerId !== userId &&
      !isCoHost &&
      !isCoordinator &&
      !isLeader &&
      role !== Role.ADMIN
    ) {
      throw new Error('Not authorized to view registrants for this event.');
    }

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
