import { Prisma } from '@prisma/client';

export const AUTH_USER_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  rollNumber: true,
  department: true,
  class: true,
  section: true,
  emailNotificationsEnabled: true,
  clubMembers: {
    select: {
      clubId: true,
      role: true,
    },
  },
} as const;

export type AuthUserPayload = Prisma.UserGetPayload<{ select: typeof AUTH_USER_SELECT }>;
