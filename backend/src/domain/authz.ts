import { prisma } from '../config/db';
import { Role } from '@prisma/client';
import { isPrivilegedClubRole } from '../utils/clubRoles';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';

export interface EventAuthTarget {
  id: string;
  clubId: string;
  organizerId: string;
  club?: { department?: string | null };
}

export function normalizeDepartment(department?: string | null): string | null {
  const trimmed = department?.trim().toUpperCase();
  return trimmed ? trimmed : null;
}

export function isSameDepartment(a?: string | null, b?: string | null): boolean {
  const normA = normalizeDepartment(a);
  const normB = normalizeDepartment(b);
  return Boolean(normA && normB && normA === normB);
}

export async function canManageEvent(
  event: EventAuthTarget,
  userId: string,
  role: Role
): Promise<boolean> {
  if (role === Role.ADMIN || event.organizerId === userId) {
    return true;
  }

  const [club, membership, coHost] = await Promise.all([
    prisma.club.findUnique({ where: { id: event.clubId }, select: { createdById: true } }),
    prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId: event.clubId, userId } },
      select: { role: true },
    }),
    prisma.eventCoHost.findUnique({
      where: { eventId_userId: { eventId: event.id, userId } },
      select: { id: true },
    }),
  ]);

  return (
    club?.createdById === userId ||
    isPrivilegedClubRole(membership?.role) ||
    coHost !== null
  );
}

export async function assertCanManageEvent(
  event: EventAuthTarget,
  userId: string,
  role: Role,
  message: string = 'Not authorized to manage this event.'
): Promise<void> {
  const allowed = await canManageEvent(event, userId, role);
  if (!allowed) {
    throw new ForbiddenError(message);
  }
}

export async function canHodAccessEvent(
  event: EventAuthTarget,
  userId: string,
  role: Role
): Promise<boolean> {
  if (role === Role.ADMIN) return true;
  if (await canManageEvent(event, userId, role)) return true;
  if (role !== Role.HOD) return false;

  const [user, club] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { department: true } }),
    event.club?.department !== undefined
      ? Promise.resolve({ department: event.club.department })
      : prisma.club.findUnique({ where: { id: event.clubId }, select: { department: true } }),
  ]);

  return isSameDepartment(user?.department, club?.department);
}

export async function assertCanReviewEvent(
  event: EventAuthTarget,
  userId: string,
  role: Role,
  message: string = 'Not authorized to approve or reject events for this department.'
): Promise<void> {
  if (role === Role.ADMIN) return;
  if (role === Role.HOD && (await canHodAccessEvent(event, userId, role))) return;
  throw new ForbiddenError(message);
}

export async function assertCanManageODs(
  event: EventAuthTarget,
  userId: string,
  role: Role,
  message: string = 'Not authorized to manage On-Duty letters for this event.'
): Promise<void> {
  if (await canHodAccessEvent(event, userId, role)) {
    return;
  }
  throw new ForbiddenError(message);
}

export async function canScanEvent(
  event: EventAuthTarget,
  userId: string,
  role: Role
): Promise<boolean> {
  if (await canHodAccessEvent(event, userId, role)) {
    return true;
  }

  const volunteer = await prisma.volunteer.findUnique({
    where: { eventId_userId: { eventId: event.id, userId } },
    select: { id: true },
  });
  return volunteer !== null;
}

export async function getClubManagementContext(
  clubId: string,
  userId: string,
  role: Role
) {
  const [club, membership] = await Promise.all([
    prisma.club.findUnique({ where: { id: clubId } }),
    prisma.clubMember.findUnique({ where: { clubId_userId: { clubId, userId } } }),
  ]);

  if (!club) {
    throw new NotFoundError('Club not found.');
  }

  const isAdmin = role === Role.ADMIN;
  const isCoordinator = club.createdById === userId;
  const isLeader = isPrivilegedClubRole(membership?.role);

  return {
    club,
    membership,
    isAdmin,
    isCoordinator,
    canManage: isAdmin || isCoordinator || isLeader,
    canDelete: isAdmin || isCoordinator,
  };
}

export async function resolveTargetUserId(input: {
  userId?: string;
  email?: string;
}): Promise<string> {
  if (input.email) {
    const user = await prisma.user.findUnique({
      where: { email: input.email.toLowerCase() },
      select: { id: true },
    });
    if (!user) {
      throw new NotFoundError('User not found. Ensure they have registered an account.');
    }
    return user.id;
  }

  if (input.userId) {
    const user = await prisma.user.findUnique({
      where: { id: input.userId },
      select: { id: true },
    });
    if (!user) {
      throw new NotFoundError('User not found.');
    }
    return user.id;
  }

  throw new BadRequestError('Either email or userId is required.');
}
