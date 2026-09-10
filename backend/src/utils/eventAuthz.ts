import { prisma } from '../config/db';
import { Role } from '@prisma/client';

export interface EventManagementContext {
  isOrganizer: boolean;
  isCoHost: boolean;
  isCoordinator: boolean;
  isLeader: boolean;
  isAdmin: boolean;
  canManage: boolean;
}

/**
 * Resolves whether `userId` may manage an event: its organizer, a co-host, the owning
 * club's creator/coordinator, a HOD/FACULTY member of that club, or a platform admin.
 * This is the "can manage this event" check duplicated (with minor variations) across
 * events/registrations/attendance/od services — centralized here so a future privileged
 * role only needs to change in one place.
 */
export async function getEventManagementContext(
  eventId: string,
  clubId: string,
  organizerId: string,
  userId: string,
  role: Role
): Promise<EventManagementContext> {
  const [club, membership, coHost] = await Promise.all([
    prisma.club.findUnique({ where: { id: clubId } }),
    prisma.clubMember.findUnique({ where: { clubId_userId: { clubId, userId } } }),
    prisma.eventCoHost.findUnique({ where: { eventId_userId: { eventId, userId } } }),
  ]);

  const isOrganizer = organizerId === userId;
  const isCoordinator = club?.createdById === userId;
  const isLeader = membership?.role === 'HOD' || membership?.role === 'FACULTY';
  const isCoHost = coHost !== null;
  const isAdmin = role === Role.ADMIN;

  return {
    isOrganizer,
    isCoHost,
    isCoordinator,
    isLeader,
    isAdmin,
    canManage: isOrganizer || isCoHost || isCoordinator || isLeader || isAdmin,
  };
}
