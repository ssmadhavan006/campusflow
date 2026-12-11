import { describe, it, expect } from '@jest/globals';
import { Role, RegistrationStatus, EventStatus } from '@prisma/client';
import { prisma } from '../config/db';
import { RegistrationsService } from '../modules/registrations/registrations.service';
import * as notifyModule from '../utils/notify';

describe('Registration Concurrency Lock Test', () => {
  let eventId: string | undefined;
  let clubId: string | undefined;
  const userIds: string[] = [];

  afterAll(async () => {
    if (eventId) {
      await prisma.registration.deleteMany({ where: { eventId } });
      await prisma.event.deleteMany({ where: { id: eventId } });
    }
    if (clubId) {
      await prisma.club.deleteMany({ where: { id: clubId } });
    }
    if (userIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await prisma.$disconnect();
  });

  it('prevents overselling by waitlisting concurrent overflow requests', async () => {
    jest.spyOn(notifyModule, 'notifyUser').mockResolvedValue({} as never);

    const organizer = await prisma.user.create({
      data: {
        email: `test-org-${Date.now()}@campusflow.com`,
        passwordHash: 'dummy',
        name: 'Test Organizer',
        role: Role.FACULTY,
      },
    });
    userIds.push(organizer.id);

    const club = await prisma.club.create({
      data: {
        name: `Test Club ${Date.now()}`,
        createdById: organizer.id,
      },
    });
    clubId = club.id;

    const event = await prisma.event.create({
      data: {
        title: 'Concurrency Test Event',
        description: 'Capacity is restricted to 5 seats.',
        // Must be in the future so registerForEvent() does not reject it as already started.
        date: new Date(Date.now() + 60 * 60 * 1000),
        duration: 60,
        location: 'Main Aud',
        capacity: 5,
        remainingSeats: 5,
        status: EventStatus.APPROVED,
        organizerId: organizer.id,
        clubId: club.id,
      },
    });
    eventId = event.id;

    const students = await Promise.all(
      Array.from({ length: 50 }).map((_, i) =>
        prisma.user.create({
          data: {
            email: `test-student-${i}-${Date.now()}@campusflow.com`,
            passwordHash: 'dummy',
            name: `Student ${i}`,
            role: Role.STUDENT,
          },
        })
      )
    );
    userIds.push(...students.map((s) => s.id));

    const results = await Promise.allSettled(
      students.map((student) => RegistrationsService.registerForEvent(event.id, student.id))
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    const dbRegistrations = await prisma.registration.findMany({
      where: { eventId: event.id },
    });

    const activeRegs = dbRegistrations.filter((r) => r.status === RegistrationStatus.ACTIVE);
    const waitlistRegs = dbRegistrations.filter((r) => r.status === RegistrationStatus.WAITLISTED);
    const updatedEvent = await prisma.event.findUnique({ where: { id: event.id } });

    expect(fulfilled.length).toBe(50);
    expect(rejected.length).toBe(0);
    expect(activeRegs.length).toBe(5);
    expect(waitlistRegs.length).toBe(45);
    expect(updatedEvent?.remainingSeats).toBe(0);
  });
});
