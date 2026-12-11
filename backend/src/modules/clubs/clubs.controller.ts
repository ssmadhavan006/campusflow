import { Request, Response } from 'express';
import { ClubsService } from './clubs.service';
import { z } from 'zod';
import { CLUB_MEMBER_ROLES } from '../../utils/clubRoles';
import { asyncHandler } from '../../utils/errors';

export const CreateClubSchema = z.object({
  body: z.object({
    name: z.string().min(3, 'Club name must be at least 3 characters'),
    description: z.string().optional(),
    department: z.string().max(32, 'Department code is too long').optional(),
  }),
});

export const UpdateClubSchema = z.object({
  body: z.object({
    name: z.string().min(3, 'Club name must be at least 3 characters').optional(),
    description: z.string().max(500, 'Description is too long').optional(),
    department: z.string().max(32, 'Department code is too long').nullable().optional(),
  }),
});

export const UpdateMemberRoleSchema = z.object({
  body: z.object({
    role: z.enum(CLUB_MEMBER_ROLES),
  }),
});

export const JoinClubSchema = z.object({
  body: z.object({
    userId: z.string().uuid('Invalid user ID').optional(),
    email: z.string().email('Invalid email').optional(),
    role: z.enum(CLUB_MEMBER_ROLES).optional(),
  }),
});

export class ClubsController {
  static create = asyncHandler(async (req: Request, res: Response) => {
    const { name, description, department } = req.body;
    const club = await ClubsService.createClub(name, description, req.user!.id, department);
    return res.status(201).json({ status: 'success', data: { club } });
  });

  static getAll = asyncHandler(async (_req: Request, res: Response) => {
    const clubs = await ClubsService.getClubs();
    return res.status(200).json({ status: 'success', data: { clubs } });
  });

  static getOne = asyncHandler(async (req: Request, res: Response) => {
    const club = await ClubsService.getClub(req.params.id);
    return res.status(200).json({ status: 'success', data: { club } });
  });

  static update = asyncHandler(async (req: Request, res: Response) => {
    const club = await ClubsService.updateClub(req.params.id, req.body, req.user!.id, req.user!.role);
    return res.status(200).json({ status: 'success', data: { club } });
  });

  static remove = asyncHandler(async (req: Request, res: Response) => {
    await ClubsService.deleteClub(req.params.id, req.user!.id, req.user!.role);
    return res.status(200).json({ status: 'success', data: null });
  });

  static leave = asyncHandler(async (req: Request, res: Response) => {
    await ClubsService.leaveClub(req.params.id, req.user!.id);
    return res.status(200).json({ status: 'success', data: null });
  });

  static removeMember = asyncHandler(async (req: Request, res: Response) => {
    await ClubsService.removeMember(req.params.id, req.params.userId, req.user!.id, req.user!.role);
    return res.status(200).json({ status: 'success', data: null });
  });

  static updateMemberRole = asyncHandler(async (req: Request, res: Response) => {
    const member = await ClubsService.updateMemberRole(
      req.params.id,
      req.params.userId,
      req.body.role,
      req.user!.id,
      req.user!.role
    );
    return res.status(200).json({ status: 'success', data: { member } });
  });

  static join = asyncHandler(async (req: Request, res: Response) => {
    const { userId, email, role } = req.body;
    const member = await ClubsService.addMember(
      req.params.id,
      { userId, email },
      role,
      req.user!.id,
      req.user!.role
    );
    return res.status(201).json({ status: 'success', data: { member } });
  });
}
