import { prisma } from '../../config/db';
import { Role } from '@prisma/client';
import { logAudit } from '../../utils/audit';
import { ClubMemberRole, isValidClubMemberRole } from '../../utils/clubRoles';

export class ClubsService {
  static async createClub(name: string, description: string | undefined, createdById: string) {
    const existing = await prisma.club.findUnique({ where: { name } });
    if (existing) {
      throw new Error('Club name already exists.');
    }

    const club = await prisma.club.create({
      data: {
        name,
        description,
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
      throw new Error('Club not found.');
    }

    return club;
  }

  static async joinClub(clubId: string, userId: string, role: ClubMemberRole = 'MEMBER') {
    if (!isValidClubMemberRole(role)) {
      throw new Error(`Invalid club role "${role}".`);
    }

    const existing = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId, userId } },
    });

    if (existing) {
      throw new Error('User is already a member of this club.');
    }

    const member = await prisma.clubMember.create({
      data: {
        clubId,
        userId,
        role,
      },
    });

    await logAudit(userId, 'CLUB_JOIN', 'ClubMember', member.id, { clubId });

    return member;
  }

  /**
   * Who may administer a department/club: its creator (the coordinator), a member
   * carrying the HOD or FACULTY club role, or a platform admin. Mirrors the shape of
   * utils/eventAuthz.ts, but for club-scoped rather than event-scoped actions.
   */
  private static async getClubManagementContext(clubId: string, userId: string, role: Role) {
    const [club, membership] = await Promise.all([
      prisma.club.findUnique({ where: { id: clubId } }),
      prisma.clubMember.findUnique({ where: { clubId_userId: { clubId, userId } } }),
    ]);

    if (!club) throw new Error('Club not found.');

    const isAdmin = role === Role.ADMIN;
    const isCoordinator = club.createdById === userId;
    const isLeader = membership?.role === 'HOD' || membership?.role === 'FACULTY';

    return {
      club,
      membership,
      isAdmin,
      isCoordinator,
      isLeader,
      /** Rename, edit description, add/remove members, change member roles. */
      canManage: isAdmin || isCoordinator || isLeader,
      /** Destructive: only the creator or a platform admin. */
      canDelete: isAdmin || isCoordinator,
    };
  }

  static async updateClub(
    clubId: string,
    data: { name?: string; description?: string },
    userId: string,
    role: Role
  ) {
    const ctx = await this.getClubManagementContext(clubId, userId, role);
    if (!ctx.canManage) {
      throw new Error('Only the club coordinator, HOD, Faculty, or admin can edit this club.');
    }

    if (data.name && data.name !== ctx.club.name) {
      const clash = await prisma.club.findUnique({ where: { name: data.name } });
      if (clash) throw new Error('Club name already exists.');
    }

    const updated = await prisma.club.update({
      where: { id: clubId },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
      },
    });

    await logAudit(userId, 'CLUB_UPDATE', 'Club', clubId, data);

    return updated;
  }

  static async deleteClub(clubId: string, userId: string, role: Role) {
    const ctx = await this.getClubManagementContext(clubId, userId, role);
    if (!ctx.canDelete) {
      throw new Error('Only the club coordinator or admin can delete this club.');
    }

    // Events hold a hard FK to their club with no cascade — refuse rather than let
    // the database throw, so the organiser gets a message they can act on.
    const eventCount = await prisma.event.count({ where: { clubId } });
    if (eventCount > 0) {
      throw new Error(
        `This club still has ${eventCount} event(s) and cannot be deleted. Delete or reassign them first.`
      );
    }

    await prisma.club.delete({ where: { id: clubId } });
    await logAudit(userId, 'CLUB_DELETE', 'Club', clubId, { name: ctx.club.name });
  }

  static async leaveClub(clubId: string, userId: string) {
    const club = await prisma.club.findUnique({ where: { id: clubId } });
    if (!club) throw new Error('Club not found.');

    if (club.createdById === userId) {
      throw new Error('The club coordinator cannot leave their own club. Transfer ownership or delete the club instead.');
    }

    const membership = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId, userId } },
    });
    if (!membership) throw new Error('You are not a member of this club.');

    await prisma.clubMember.delete({ where: { id: membership.id } });
    await logAudit(userId, 'CLUB_LEAVE', 'ClubMember', membership.id, { clubId });
  }

  static async removeMember(clubId: string, targetUserId: string, requesterId: string, role: Role) {
    const ctx = await this.getClubManagementContext(clubId, requesterId, role);
    if (!ctx.canManage) {
      throw new Error('Only the club coordinator, HOD, Faculty, or admin can remove members.');
    }

    if (ctx.club.createdById === targetUserId) {
      throw new Error('The club coordinator cannot be removed from their own club.');
    }

    const membership = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId, userId: targetUserId } },
    });
    if (!membership) throw new Error('Membership not found.');

    // Only the coordinator or an admin may remove a privileged member — otherwise one
    // FACULTY member could quietly remove another.
    if ((membership.role === 'HOD' || membership.role === 'FACULTY') && !ctx.isCoordinator && !ctx.isAdmin) {
      throw new Error('Only the club coordinator or admin can remove HOD/Faculty members.');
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
      throw new Error(`Invalid club role "${newRole}".`);
    }

    const ctx = await this.getClubManagementContext(clubId, requesterId, role);
    if (!ctx.canManage) {
      throw new Error('Only the club coordinator, HOD, Faculty, or admin can change member roles.');
    }

    // Granting HOD/FACULTY is an escalation — restrict it to the coordinator or admin,
    // matching the same rule already enforced when adding a member.
    if ((newRole === 'HOD' || newRole === 'FACULTY') && !ctx.isCoordinator && !ctx.isAdmin) {
      throw new Error('Only the club coordinator or admin can assign HOD/Faculty roles.');
    }

    const membership = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId, userId: targetUserId } },
    });
    if (!membership) throw new Error('Membership not found.');

    if ((membership.role === 'HOD' || membership.role === 'FACULTY') && !ctx.isCoordinator && !ctx.isAdmin) {
      throw new Error('Only the club coordinator or admin can change the role of an HOD/Faculty member.');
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
