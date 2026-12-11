import { prisma } from '../../config/db';
import { Role } from '@prisma/client';
import { logAudit } from '../../utils/audit';
import { ClubMemberRole, isPrivilegedClubRole, isValidClubMemberRole } from '../../utils/clubRoles';
import { getClubManagementContext, normalizeDepartment, resolveTargetUserId } from '../../domain/authz';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';

export class ClubsService {
  static async createClub(
    name: string,
    description: string | undefined,
    createdById: string,
    department?: string | null
  ) {
    const existing = await prisma.club.findUnique({ where: { name } });
    if (existing) {
      throw new ConflictError('Club name already exists.');
    }

    const club = await prisma.club.create({
      data: {
        name,
        description,
        department: normalizeDepartment(department),
        createdById,
      },
    });

    await prisma.clubMember.create({
      data: {
        clubId: club.id,
        userId: createdById,
        role: 'LEADER',
      },
    });

    await logAudit(createdById, 'CLUB_CREATE', 'Club', club.id);

    return club;
  }

  static async getClubs() {
    return prisma.club.findMany({
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        _count: { select: { members: true, events: true } },
      },
    });
  }

  static async getClub(id: string) {
    const club = await prisma.club.findUnique({
      where: { id },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        members: {
          include: {
            user: { select: { id: true, name: true, email: true, role: true } },
          },
        },
        events: true,
      },
    });

    if (!club) {
      throw new NotFoundError('Club not found.');
    }

    return club;
  }

  static async addMember(
    clubId: string,
    target: { userId?: string; email?: string },
    memberRole: ClubMemberRole = 'MEMBER',
    requesterId: string,
    requesterRole: Role
  ) {
    if (!isValidClubMemberRole(memberRole)) {
      throw new BadRequestError(`Invalid club role "${memberRole}".`);
    }

    const ctx = await getClubManagementContext(clubId, requesterId, requesterRole);
    if (!ctx.canManage) {
      throw new ForbiddenError('Only the club coordinator, HOD, Faculty, or admin can add members.');
    }

    if (isPrivilegedClubRole(memberRole) && !ctx.isCoordinator && !ctx.isAdmin) {
      throw new ForbiddenError('Only the club coordinator or admin can assign privileged club roles.');
    }

    const targetUserId = await resolveTargetUserId(target);

    const existing = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId, userId: targetUserId } },
    });
    if (existing) {
      throw new ConflictError('User is already a member of this club.');
    }

    const member = await prisma.clubMember.create({
      data: {
        clubId,
        userId: targetUserId,
        role: memberRole,
      },
    });

    await logAudit(requesterId, 'CLUB_JOIN', 'ClubMember', member.id, { clubId, targetUserId });

    return member;
  }

  static async updateClub(
    clubId: string,
    data: { name?: string; description?: string; department?: string | null },
    userId: string,
    role: Role
  ) {
    const ctx = await getClubManagementContext(clubId, userId, role);
    if (!ctx.canManage) {
      throw new ForbiddenError('Only the club coordinator, HOD, Faculty, or admin can edit this club.');
    }

    if (data.name && data.name !== ctx.club.name) {
      const clash = await prisma.club.findUnique({ where: { name: data.name } });
      if (clash) throw new ConflictError('Club name already exists.');
    }

    const updated = await prisma.club.update({
      where: { id: clubId },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.department !== undefined ? { department: normalizeDepartment(data.department) } : {}),
      },
    });

    await logAudit(userId, 'CLUB_UPDATE', 'Club', clubId, data);

    return updated;
  }

  static async deleteClub(clubId: string, userId: string, role: Role) {
    const ctx = await getClubManagementContext(clubId, userId, role);
    if (!ctx.canDelete) {
      throw new ForbiddenError('Only the club coordinator or admin can delete this club.');
    }

    // Events hold a hard FK to their club with no cascade — fail with an actionable message.
    const eventCount = await prisma.event.count({ where: { clubId } });
    if (eventCount > 0) {
      throw new BadRequestError(
        `This club still has ${eventCount} event(s) and cannot be deleted. Delete or reassign them first.`
      );
    }

    await prisma.club.delete({ where: { id: clubId } });
    await logAudit(userId, 'CLUB_DELETE', 'Club', clubId, { name: ctx.club.name });
  }

  static async leaveClub(clubId: string, userId: string) {
    const club = await prisma.club.findUnique({ where: { id: clubId } });
    if (!club) throw new NotFoundError('Club not found.');

    if (club.createdById === userId) {
      throw new ForbiddenError(
        'The club coordinator cannot leave their own club. Transfer ownership or delete the club instead.'
      );
    }

    const membership = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId, userId } },
    });
    if (!membership) throw new NotFoundError('You are not a member of this club.');

    await prisma.clubMember.delete({ where: { id: membership.id } });
    await logAudit(userId, 'CLUB_LEAVE', 'ClubMember', membership.id, { clubId });
  }

  static async removeMember(clubId: string, targetUserId: string, requesterId: string, role: Role) {
    const ctx = await getClubManagementContext(clubId, requesterId, role);
    if (!ctx.canManage) {
      throw new ForbiddenError('Only the club coordinator, HOD, Faculty, or admin can remove members.');
    }

    if (ctx.club.createdById === targetUserId) {
      throw new ForbiddenError('The club coordinator cannot be removed from their own club.');
    }

    const membership = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId, userId: targetUserId } },
    });
    if (!membership) throw new NotFoundError('Membership not found.');

    if (isPrivilegedClubRole(membership.role) && !ctx.isCoordinator && !ctx.isAdmin) {
      throw new ForbiddenError('Only the club coordinator or admin can remove HOD/Faculty members.');
    }

    await prisma.clubMember.delete({ where: { id: membership.id } });
    await logAudit(requesterId, 'CLUB_MEMBER_REMOVE', 'ClubMember', membership.id, {
      clubId,
      userId: targetUserId,
    });
  }

  static async updateMemberRole(
    clubId: string,
    targetUserId: string,
    newRole: ClubMemberRole,
    requesterId: string,
    role: Role
  ) {
    if (!isValidClubMemberRole(newRole)) {
      throw new BadRequestError(`Invalid club role "${newRole}".`);
    }

    const ctx = await getClubManagementContext(clubId, requesterId, role);
    if (!ctx.canManage) {
      throw new ForbiddenError('Only the club coordinator, HOD, Faculty, or admin can change member roles.');
    }

    if (isPrivilegedClubRole(newRole) && !ctx.isCoordinator && !ctx.isAdmin) {
      throw new ForbiddenError('Only the club coordinator or admin can assign privileged club roles.');
    }

    const membership = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId, userId: targetUserId } },
    });
    if (!membership) throw new NotFoundError('Membership not found.');

    if (ctx.club.createdById === targetUserId) {
      throw new ForbiddenError('The club coordinator role cannot be changed.');
    }

    if (isPrivilegedClubRole(membership.role) && !ctx.isCoordinator && !ctx.isAdmin) {
      throw new ForbiddenError('Only the club coordinator or admin can change the role of an HOD/Faculty member.');
    }

    const updated = await prisma.clubMember.update({
      where: { id: membership.id },
      data: { role: newRole },
    });

    await logAudit(requesterId, 'CLUB_MEMBER_ROLE_UPDATE', 'ClubMember', membership.id, {
      clubId,
      userId: targetUserId,
      role: newRole,
    });

    return updated;
  }
}
