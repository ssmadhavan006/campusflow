export type ChipColor = 'default' | 'primary' | 'secondary' | 'error' | 'info' | 'success' | 'warning';

export const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Pending Approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  REGISTRATION_CLOSED: 'Registration Closed',
  ONGOING: 'Ongoing',
  COMPLETED: 'Completed',
  ATTENDANCE_VERIFIED: 'Attendance Verified',
  OD_GENERATED: 'OD Issued',
  PENDING: 'Pending',
  ACTIVE: 'Active',
  WAITLISTED: 'Waitlisted',
  CANCELLED: 'Cancelled',
  PAID: 'Paid',
  FAILED: 'Failed',
  REFUNDED: 'Refunded',
  HOD: 'HOD',
  ADMIN: 'Admin',
  FACULTY: 'Faculty',
  STUDENT: 'Student',
  COORDINATOR: 'Coordinator',
  LEADER: 'Leader',
  MEMBER: 'Member',
};

export function formatStatus(status: string): string {
  return (
    STATUS_LABELS[status] ??
    status
      .toLowerCase()
      .split('_')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ')
  );
}

export function formatCurrency(amount: number | string): string {
  return `₹${Number(amount).toFixed(2)}`;
}

export function getRegistrationStatusColor(status: string): ChipColor {
  switch (status) {
    case 'ACTIVE':
      return 'success';
    case 'PENDING':
      return 'warning';
    case 'WAITLISTED':
      return 'info';
    case 'CANCELLED':
      return 'error';
    default:
      return 'default';
  }
}

export function getEventStatusColor(status: string): ChipColor {
  switch (status) {
    case 'APPROVED':
    case 'ATTENDANCE_VERIFIED':
      return 'success';
    case 'PENDING_APPROVAL':
      return 'warning';
    case 'REJECTED':
      return 'error';
    case 'ONGOING':
      return 'primary';
    case 'COMPLETED':
      return 'secondary';
    case 'OD_GENERATED':
      return 'info';
    default:
      return 'default';
  }
}

export function toLocalDateTimeInput(isoDate: string): string {
  const date = new Date(isoDate);
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}
