export type Role = 'STUDENT' | 'FACULTY' | 'HOD' | 'ADMIN';

export type ClubMemberRole =
  | 'MEMBER'
  | 'STUDENT'
  | 'LEADER'
  | 'CO_LEADER'
  | 'COORDINATOR'
  | 'FACULTY'
  | 'HOD';

export type EventStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'REGISTRATION_CLOSED'
  | 'ONGOING'
  | 'COMPLETED'
  | 'ATTENDANCE_VERIFIED'
  | 'OD_GENERATED';

export type RegistrationStatus = 'PENDING' | 'ACTIVE' | 'WAITLISTED' | 'CANCELLED';

export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  rollNumber?: string | null;
  department?: string | null;
  class?: string | null;
  section?: string | null;
  emailNotificationsEnabled?: boolean;
  clubMembers?: {
    clubId: string;
    role: ClubMemberRole;
  }[];
}

export interface EventSummary {
  id: string;
  title: string;
  description: string;
  date: string;
  registrationDeadline?: string | null;
  duration: number;
  location: string;
  category?: string | null;
  capacity: number;
  remainingSeats: number;
  isPaid: boolean;
  price: string | number;
  status: EventStatus;
  poster?: string | null;
  organizerId: string;
  club: { id: string; name: string; department?: string | null };
  organizer: { id: string; name: string; email?: string };
  _count?: { registrations: number; attendance: number };
  waitlistCount?: number;
  activeCount?: number;
  revenueCollected?: number;
  revenuePending?: number;
}

export interface PublicEventSummary {
  id: string;
  title: string;
  date: string;
  registrationDeadline?: string | null;
  duration: number;
  location: string;
  category?: string | null;
  capacity: number;
  remainingSeats: number;
  isPaid: boolean;
  price: string | number;
  status: EventStatus;
  club: { name: string; department?: string | null };
}

export interface EventPerson {
  id: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
}

export interface EventDetailData extends EventSummary {
  volunteers?: EventPerson[];
  coHosts?: EventPerson[];
}

export interface RegistrationItem {
  id: string;
  eventId: string;
  status: RegistrationStatus;
  createdAt: string;
  qrToken: string;
  event: {
    id: string;
    title: string;
    date: string;
    location: string;
    isPaid: boolean;
    price: string;
    club: { name: string };
  };
  payment?: {
    id: string;
    status: PaymentStatus;
    amount: string;
    reference?: string | null;
  } | null;
  attendance?: {
    scannedAt: string;
  } | null;
  odLetter?: {
    id: string;
    verificationId: string;
    referenceNumber?: string | null;
    academicTerm?: string | null;
    revoked?: boolean;
    revocationReason?: string | null;
    revokedAt?: string | null;
  } | null;
}

export interface RegistrantItem {
  id: string;
  student: {
    id?: string;
    name: string;
    email: string;
    rollNumber?: string | null;
    department?: string | null;
  };
  status: RegistrationStatus;
  payment?: {
    status: PaymentStatus;
    reference?: string | null;
  } | null;
  attendance?: {
    scannedAt: string;
  } | null;
  odLetter?: {
    id: string;
    verificationId: string;
    referenceNumber?: string | null;
    academicTerm?: string | null;
    revoked?: boolean;
    revocationReason?: string | null;
    revokedAt?: string | null;
  } | null;
}

export interface AttendanceRecord {
  id: string;
  eventId?: string;
  scannedAt: string;
  registration: {
    student: {
      name: string;
      rollNumber?: string | null;
      department?: string | null;
    };
  };
  volunteer: {
    name: string;
  };
}

export interface Announcement {
  id: string;
  content: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface Club {
  id: string;
  name: string;
  description?: string | null;
  department?: string | null;
  createdBy: { id?: string; name: string; email: string };
  _count: { members: number; events: number };
}

export interface ClubMember {
  id: string;
  clubId: string;
  userId: string;
  role: ClubMemberRole;
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
  };
}

export interface ODLetterItem {
  id: string;
  verificationId: string;
  referenceNumber?: string | null;
  academicTerm?: string | null;
  approvalTimestamp: string;
  revoked?: boolean;
  revocationReason?: string | null;
  revokedAt?: string | null;
  registration: {
    event: {
      title: string;
      date: string;
      duration: number;
    };
  };
}

export interface EventAnalytics {
  totalRegistrations: number;
  checkInRate: number;
  revenue: {
    collected: number | string;
    pending: number | string;
  };
  registrationTrend: {
    date: string;
    signups: number;
    cumulative: number;
  }[];
  statusBreakdown: Record<string, number>;
}

export interface AdminStats {
  users: { total: number; students: number; faculty: number; hods: number; admins: number };
  events: { total: number; approved: number; ongoing: number; completed: number; pending: number };
  registrations: { total: number; active: number; pending: number; waitlisted: number; cancelled: number };
  attendance: { scans: number };
  auditLogs?: number;
}

export interface AuditLogItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  timestamp: string;
  metadata?: unknown;
  user?: {
    name: string;
    email: string;
  } | null;
}
