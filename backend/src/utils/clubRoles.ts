/**
 * Single source of truth for the free-text values stored in `ClubMember.role`. The column
 * itself has no DB-level constraint (see AUDIT_REPORT.md ISSUE-021), so every write path
 * must validate against this list — a typo'd role silently fails every downstream
 * `role === 'LEADER'`-style check with no error.
 */
export const CLUB_MEMBER_ROLES = ['MEMBER', 'LEADER', 'CO_LEADER', 'COORDINATOR', 'FACULTY', 'HOD'] as const;

export type ClubMemberRole = (typeof CLUB_MEMBER_ROLES)[number];

export const isValidClubMemberRole = (role: string): role is ClubMemberRole =>
  (CLUB_MEMBER_ROLES as readonly string[]).includes(role);
