import { EventStatus } from '@prisma/client';

export const PUBLIC_EVENT_STATUSES: readonly EventStatus[] = [
  EventStatus.APPROVED,
  EventStatus.REGISTRATION_CLOSED,
  EventStatus.ONGOING,
  EventStatus.COMPLETED,
  EventStatus.ATTENDANCE_VERIFIED,
  EventStatus.OD_GENERATED,
];

export const PRIVATE_EVENT_STATUSES: readonly EventStatus[] = [
  EventStatus.DRAFT,
  EventStatus.PENDING_APPROVAL,
  EventStatus.REJECTED,
];

export const ATTENDANCE_SCANNABLE_STATUSES: readonly EventStatus[] = [
  EventStatus.APPROVED,
  EventStatus.REGISTRATION_CLOSED,
  EventStatus.ONGOING,
  EventStatus.COMPLETED,
];

export const OD_APPROVABLE_STATUSES: readonly EventStatus[] = [
  EventStatus.COMPLETED,
  EventStatus.ATTENDANCE_VERIFIED,
  EventStatus.OD_GENERATED,
];

const ALLOWED_TRANSITIONS: Record<EventStatus, readonly EventStatus[]> = {
  [EventStatus.DRAFT]: [EventStatus.PENDING_APPROVAL],
  [EventStatus.PENDING_APPROVAL]: [EventStatus.APPROVED, EventStatus.REJECTED],
  [EventStatus.APPROVED]: [EventStatus.REGISTRATION_CLOSED, EventStatus.ONGOING, EventStatus.COMPLETED],
  [EventStatus.REJECTED]: [EventStatus.PENDING_APPROVAL, EventStatus.DRAFT],
  [EventStatus.REGISTRATION_CLOSED]: [EventStatus.ONGOING, EventStatus.COMPLETED],
  [EventStatus.ONGOING]: [EventStatus.COMPLETED],
  [EventStatus.COMPLETED]: [EventStatus.ATTENDANCE_VERIFIED, EventStatus.OD_GENERATED],
  [EventStatus.ATTENDANCE_VERIFIED]: [EventStatus.OD_GENERATED],
  [EventStatus.OD_GENERATED]: [],
};

export const validateStatusTransition = (current: EventStatus, next: EventStatus): boolean =>
  ALLOWED_TRANSITIONS[current]?.includes(next) ?? false;
