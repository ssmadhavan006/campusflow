/**
 * Single source of truth for the free-text values stored in `ClubMember.role`.
 * The column has no DB-level enum constraint, so every write path validates
 * against this list and privileged checks read from `PRIVILEGED_CLUB_ROLES`.
 */
export const CLUB_MEMBER_ROLES = [
  'MEMBER',
  'STUDENT',
  'LEADER',
  'CO_LEADER',
  'COORDINATOR',
  'FACULTY',
  'HOD',
] as const;

export type ClubMemberRole = (typeof CLUB_MEMBER_ROLES)[number];

export const PRIVILEGED_CLUB_ROLES: readonly ClubMemberRole[] = [
  'HOD',
  'FACULTY',
  'COORDINATOR',
  'LEADER',
];

export const isValidClubMemberRole = (role: string): role is ClubMemberRole =>
  (CLUB_MEMBER_ROLES as readonly string[]).includes(role);

export const isPrivilegedClubRole = (role?: string | null): boolean =>
  Boolean(role && (PRIVILEGED_CLUB_ROLES as readonly string[]).includes(role));
