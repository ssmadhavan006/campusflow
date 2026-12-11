import { Role } from '@prisma/client';
import { prisma } from '../config/db';
import {
  assertCanManageEvent,
  assertCanManageODs,
  assertCanReviewEvent,
  canHodAccessEvent,
  canManageEvent,
  canScanEvent,
  getClubManagementContext,
  isSameDepartment,
  resolveTargetUserId,
} from '../domain/authz';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';

describe('domain authorization', () => {
  const event = { id: 'ev-1', clubId: 'club-1', organizerId: 'org-1' };

  const blockUnexpectedDbCalls = () => {
    jest.spyOn(prisma.club, 'findUnique').mockRejectedValue(new Error('Unexpected DB query'));
    jest.spyOn(prisma.clubMember, 'findUnique').mockRejectedValue(new Error('Unexpected DB query'));
    jest.spyOn(prisma.eventCoHost, 'findUnique').mockRejectedValue(new Error('Unexpected DB query'));
    jest.spyOn(prisma.volunteer, 'findUnique').mockRejectedValue(new Error('Unexpected DB query'));
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('allows ADMIN and event organizer without querying relations', async () => {
    blockUnexpectedDbCalls();

    await expect(canManageEvent(event, 'admin-1', Role.ADMIN)).resolves.toBe(true);
    await expect(canManageEvent(event, 'org-1', Role.FACULTY)).resolves.toBe(true);
  });

  it('allows club creator to manage an event', async () => {
    jest.spyOn(prisma.club, 'findUnique').mockResolvedValue({ createdById: 'coord-1' } as never);
    jest.spyOn(prisma.clubMember, 'findUnique').mockResolvedValue(null);
    jest.spyOn(prisma.eventCoHost, 'findUnique').mockResolvedValue(null);

    await expect(canManageEvent(event, 'coord-1', Role.FACULTY)).resolves.toBe(true);
  });

  it('allows privileged club members to manage an event', async () => {
    jest.spyOn(prisma.club, 'findUnique').mockResolvedValue({ createdById: 'other' } as never);
    jest.spyOn(prisma.clubMember, 'findUnique').mockResolvedValue({ role: 'HOD' } as never);
    jest.spyOn(prisma.eventCoHost, 'findUnique').mockResolvedValue(null);

    await expect(canManageEvent(event, 'club-hod', Role.FACULTY)).resolves.toBe(true);
  });

  it('allows event co-hosts to manage an event', async () => {
    jest.spyOn(prisma.club, 'findUnique').mockResolvedValue({ createdById: 'other' } as never);
    jest.spyOn(prisma.clubMember, 'findUnique').mockResolvedValue({ role: 'STUDENT' } as never);
    jest.spyOn(prisma.eventCoHost, 'findUnique').mockResolvedValue({ id: 'ch-1' } as never);

    await expect(canManageEvent(event, 'cohost-1', Role.FACULTY)).resolves.toBe(true);
  });

  it('denies unrelated users and throws ForbiddenError from assertCanManageEvent', async () => {
    jest.spyOn(prisma.club, 'findUnique').mockResolvedValue({ createdById: 'other' } as never);
    jest.spyOn(prisma.clubMember, 'findUnique').mockResolvedValue(null);
    jest.spyOn(prisma.eventCoHost, 'findUnique').mockResolvedValue(null);

    await expect(canManageEvent(event, 'stranger', Role.FACULTY)).resolves.toBe(false);
    await expect(assertCanManageEvent(event, 'student-1', Role.STUDENT, 'Denied')).rejects.toThrow(
      ForbiddenError
    );
  });

  it('scopes HOD access by non-null department and allows assigned volunteers to scan', async () => {
    expect(isSameDepartment('cse', ' CSE ')).toBe(true);
    expect(isSameDepartment(null, null)).toBe(false);
    expect(isSameDepartment('', 'CSE')).toBe(false);

    jest.spyOn(prisma.club, 'findUnique').mockResolvedValue({ createdById: 'other', department: 'CSE' } as never);
    jest.spyOn(prisma.clubMember, 'findUnique').mockResolvedValue(null);
    jest.spyOn(prisma.eventCoHost, 'findUnique').mockResolvedValue(null);
    jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({ department: 'cse' } as never);
    await expect(canScanEvent(event, 'hod-cse', Role.HOD)).resolves.toBe(true);

    jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({ department: 'ECE' } as never);
    jest.spyOn(prisma.volunteer, 'findUnique').mockResolvedValueOnce(null);
    await expect(canScanEvent(event, 'hod-ece', Role.HOD)).resolves.toBe(false);

    jest.spyOn(prisma.volunteer, 'findUnique').mockResolvedValue({ id: 'vol-1' } as never);
    await expect(canScanEvent(event, 'student-vol', Role.STUDENT)).resolves.toBe(true);

    jest.spyOn(prisma.volunteer, 'findUnique').mockResolvedValue(null);
    await expect(canScanEvent(event, 'random-student', Role.STUDENT)).resolves.toBe(false);
  });

  it('computes club management permissions and throws NotFoundError for missing club', async () => {
    jest.spyOn(prisma.club, 'findUnique').mockResolvedValueOnce(null);
    jest.spyOn(prisma.clubMember, 'findUnique').mockResolvedValueOnce(null);
    await expect(getClubManagementContext('missing', 'u1', Role.ADMIN)).rejects.toThrow(NotFoundError);

    jest.spyOn(prisma.club, 'findUnique').mockResolvedValueOnce({ id: 'club-1', createdById: 'coord-1' } as never);
    jest.spyOn(prisma.clubMember, 'findUnique').mockResolvedValueOnce({ role: 'FACULTY' } as never);
    const facCtx = await getClubManagementContext('club-1', 'fac-1', Role.FACULTY);
    expect(facCtx.canManage).toBe(true);
    expect(facCtx.canDelete).toBe(false);

    jest.spyOn(prisma.club, 'findUnique').mockResolvedValueOnce({ id: 'club-1', createdById: 'coord-1' } as never);
    jest.spyOn(prisma.clubMember, 'findUnique').mockResolvedValueOnce(null);
    const coordCtx = await getClubManagementContext('club-1', 'coord-1', Role.FACULTY);
    expect(coordCtx.canManage).toBe(true);
    expect(coordCtx.canDelete).toBe(true);
  });

  it('resolves target userId by email or id and throws NotFoundError when missing', async () => {
    await expect(resolveTargetUserId({})).rejects.toThrow(BadRequestError);

    jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(null);
    await expect(resolveTargetUserId({ userId: 'missing-id' })).rejects.toThrow(NotFoundError);

    jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({ id: 'u-123' } as never);
    await expect(resolveTargetUserId({ userId: 'u-123' })).resolves.toBe('u-123');

    jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(null);
    await expect(resolveTargetUserId({ email: 'missing@example.com' })).rejects.toThrow(NotFoundError);

    jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({ id: 'u-456' } as never);
    await expect(resolveTargetUserId({ email: 'USER@Example.com' })).resolves.toBe('u-456');
  });

  it('enforces HOD department scope in assertCanManageODs and assertCanReviewEvent', async () => {
    jest.spyOn(prisma.club, 'findUnique').mockResolvedValue({ createdById: 'other', department: 'CSE' } as never);
    jest.spyOn(prisma.clubMember, 'findUnique').mockResolvedValue(null);
    jest.spyOn(prisma.eventCoHost, 'findUnique').mockResolvedValue(null);

    jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({ department: 'CSE' } as never);
    await expect(assertCanManageODs(event, 'hod-cse', Role.HOD)).resolves.toBeUndefined();

    jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({ department: 'MECH' } as never);
    await expect(assertCanManageODs(event, 'hod-mech', Role.HOD)).rejects.toThrow(ForbiddenError);

    jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({ department: 'MECH' } as never);
    await expect(assertCanReviewEvent(event, 'hod-mech', Role.HOD)).rejects.toThrow(ForbiddenError);

    // Null-department clubs must not match null-department HODs
    jest.spyOn(prisma.club, 'findUnique').mockResolvedValue({ createdById: 'other', department: null } as never);
    jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({ department: null } as never);
    await expect(canHodAccessEvent(event, 'hod-null', Role.HOD)).resolves.toBe(false);

    await expect(assertCanManageODs(event, 'student-1', Role.STUDENT)).rejects.toThrow(ForbiddenError);
  });
});
