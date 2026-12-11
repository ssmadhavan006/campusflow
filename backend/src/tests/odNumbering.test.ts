import { computeAcademicTerm, deriveDeptCode } from '../modules/od/od.service';

describe('OD metadata helpers', () => {
  it('computes academic term from event date', () => {
    expect(computeAcademicTerm(new Date('2026-02-15T10:00:00Z'))).toBe('2026-EVEN');
    expect(computeAcademicTerm(new Date('2026-09-10T10:00:00Z'))).toBe('2026-ODD');
  });

  it('derives department code safely with GEN fallback', () => {
    expect(deriveDeptCode(' cse ', 'ECE')).toBe('CSE');
    expect(deriveDeptCode(null, 'ece-2026')).toBe('ECE2026');
    expect(deriveDeptCode(null, null)).toBe('GEN');
  });
});
