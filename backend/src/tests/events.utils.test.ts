import { EventStatus } from '@prisma/client';
import {
  ATTENDANCE_SCANNABLE_STATUSES,
  OD_APPROVABLE_STATUSES,
  PRIVATE_EVENT_STATUSES,
  PUBLIC_EVENT_STATUSES,
  validateStatusTransition,
} from '../modules/events/events.utils';
import {
  CLUB_MEMBER_ROLES,
  isPrivilegedClubRole,
  isValidClubMemberRole,
} from '../utils/clubRoles';

describe('event lifecycle rules', () => {
  it('partitions all EventStatus values cleanly between public and private', () => {
    const all = Object.values(EventStatus);
    const combined = [...PUBLIC_EVENT_STATUSES, ...PRIVATE_EVENT_STATUSES];
    expect(combined.sort()).toEqual(all.sort());
  });

  it('allows expected forward and rejection transitions', () => {
    expect(validateStatusTransition(EventStatus.DRAFT, EventStatus.PENDING_APPROVAL)).toBe(true);
    expect(validateStatusTransition(EventStatus.PENDING_APPROVAL, EventStatus.APPROVED)).toBe(true);
    expect(validateStatusTransition(EventStatus.PENDING_APPROVAL, EventStatus.REJECTED)).toBe(true);
    expect(validateStatusTransition(EventStatus.REJECTED, EventStatus.DRAFT)).toBe(true);
    expect(validateStatusTransition(EventStatus.COMPLETED, EventStatus.ATTENDANCE_VERIFIED)).toBe(true);
    expect(validateStatusTransition(EventStatus.COMPLETED, EventStatus.OD_GENERATED)).toBe(true);
    expect(validateStatusTransition(EventStatus.ATTENDANCE_VERIFIED, EventStatus.OD_GENERATED)).toBe(true);
  });

  it('blocks invalid backward or skipped transitions', () => {
    expect(validateStatusTransition(EventStatus.DRAFT, EventStatus.APPROVED)).toBe(false);
    expect(validateStatusTransition(EventStatus.APPROVED, EventStatus.DRAFT)).toBe(false);
    expect(validateStatusTransition(EventStatus.OD_GENERATED, EventStatus.COMPLETED)).toBe(false);
  });

  it('aligns OD approvable and scannable statuses', () => {
    expect(OD_APPROVABLE_STATUSES).toContain(EventStatus.COMPLETED);
    expect(OD_APPROVABLE_STATUSES).toContain(EventStatus.ATTENDANCE_VERIFIED);
    expect(ATTENDANCE_SCANNABLE_STATUSES).not.toContain(EventStatus.DRAFT);
    expect(ATTENDANCE_SCANNABLE_STATUSES).not.toContain(EventStatus.OD_GENERATED);
  });
});

describe('club member roles', () => {
  it('accepts valid member roles including STUDENT and rejects unknown roles', () => {
    for (const role of CLUB_MEMBER_ROLES) {
      expect(isValidClubMemberRole(role)).toBe(true);
    }
    expect(isValidClubMemberRole('UNKNOWN')).toBe(false);
  });

  it('treats HOD, FACULTY, COORDINATOR, and LEADER as privileged', () => {
    expect(isPrivilegedClubRole('HOD')).toBe(true);
    expect(isPrivilegedClubRole('FACULTY')).toBe(true);
    expect(isPrivilegedClubRole('COORDINATOR')).toBe(true);
    expect(isPrivilegedClubRole('LEADER')).toBe(true);
    expect(isPrivilegedClubRole('STUDENT')).toBe(false);
    expect(isPrivilegedClubRole('MEMBER')).toBe(false);
    expect(isPrivilegedClubRole(null)).toBe(false);
  });
});
