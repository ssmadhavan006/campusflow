import { Role, User } from '../types/domain';

export const ROLE_GROUPS = {
  studentPages: ['STUDENT', 'ADMIN'] as Role[],
  organizerPages: ['FACULTY', 'HOD', 'ADMIN'] as Role[],
  approverPages: ['HOD', 'ADMIN'] as Role[],
  scannerPages: ['STUDENT', 'FACULTY', 'HOD', 'ADMIN'] as Role[],
  adminPages: ['ADMIN'] as Role[],
};

export const USER_ROLE_OPTIONS: readonly { value: Role; label: string }[] = [
  { value: 'STUDENT', label: 'Student' },
  { value: 'FACULTY', label: 'Faculty' },
  { value: 'HOD', label: 'Head of Department (HOD)' },
  { value: 'ADMIN', label: 'Administrator' },
];

export const DEPARTMENT_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'CSE', label: 'Computer Science & Engineering (CSE)' },
  { value: 'IT', label: 'Information Technology (IT)' },
  { value: 'ECE', label: 'Electronics & Communication (ECE)' },
  { value: 'EEE', label: 'Electrical & Electronics (EEE)' },
  { value: 'MECH', label: 'Mechanical Engineering (MECH)' },
  { value: 'CIVIL', label: 'Civil Engineering (CIVIL)' },
  { value: 'MBA', label: 'Master of Business Administration (MBA)' },
];

export function hasAnyRole(user: User | null, roles: readonly Role[]): boolean {
  return Boolean(user && roles.includes(user.role));
}

export function canScanAttendance(user: User | null): boolean {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'FACULTY' || user.role === 'HOD') {
    return true;
  }
  return user.role === 'STUDENT' && Boolean(user.clubMembers && user.clubMembers.length > 0);
}

export function isProfileComplete(user: User | null): boolean {
  if (!user) return true;
  if (user.role === 'STUDENT') {
    return Boolean(user.rollNumber && user.department);
  }
  if (user.role === 'FACULTY' || user.role === 'HOD') {
    return Boolean(user.department);
  }
  return true;
}

export function getDefaultDashboardPath(role?: Role): string {
  switch (role) {
    case 'STUDENT':
      return '/student-dashboard';
    case 'FACULTY':
      return '/organizer-dashboard';
    case 'HOD':
      return '/faculty-dashboard';
    case 'ADMIN':
      return '/admin-dashboard';
    default:
      return '/events';
  }
}
