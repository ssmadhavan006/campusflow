import bcrypt from 'bcrypt';
import { Prisma, Role } from '@prisma/client';
import { prisma } from '../config/db';
import { ConflictError } from '../utils/errors';

export async function createUserAccount<T extends Prisma.UserSelect>(
  data: {
    email: string;
    password: string;
    name: string;
    role: Role;
    rollNumber?: string | null;
    department?: string | null;
    class?: string | null;
    section?: string | null;
    isVerified?: boolean;
  },
  select: T
) {
  const email = data.email.toLowerCase();
  const orFilters: Prisma.UserWhereInput[] = [{ email }];
  if (data.rollNumber) {
    orFilters.push({ rollNumber: data.rollNumber });
  }

  const existingUser = await prisma.user.findFirst({ where: { OR: orFilters } });
  if (existingUser) {
    throw new ConflictError('User with this email or roll number already exists.');
  }

  const passwordHash = await bcrypt.hash(data.password, 10);

  return prisma.user.create({
    data: {
      email,
      passwordHash,
      name: data.name,
      role: data.role,
      rollNumber: data.rollNumber || null,
      department: data.department || null,
      class: data.class || null,
      section: data.section || null,
      ...(data.isVerified !== undefined ? { isVerified: data.isVerified } : {}),
    },
    select,
  });
}
