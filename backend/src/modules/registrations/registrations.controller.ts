import { Request, Response } from 'express';
import { RegistrationsService } from './registrations.service';
import { z } from 'zod';
import { asyncHandler } from '../../utils/errors';
import { parsePagination } from '../../utils/pagination';

export const RegisterForEventSchema = z.object({
  body: z.object({
    eventId: z.string().uuid('Invalid Event ID'),
  }),
});

export const SubmitReferenceSchema = z.object({
  body: z.object({
    reference: z
      .string()
      .trim()
      .min(5, 'Transaction reference must be at least 5 characters')
      .max(64, 'Transaction reference is too long'),
  }),
});

export const VerifyPaymentSchema = z.object({
  body: z.object({
    reference: z.string().min(5, 'Reference string must be at least 5 characters'),
    status: z.enum(['PAID', 'FAILED']),
  }),
});

export class RegistrationsController {
  static register = asyncHandler(async (req: Request, res: Response) => {
    const reg = await RegistrationsService.registerForEvent(req.body.eventId, req.user!.id);
    return res.status(201).json({ status: 'success', data: { registration: reg } });
  });

  static cancel = asyncHandler(async (req: Request, res: Response) => {
    const reg = await RegistrationsService.cancelRegistration(req.params.id, req.user!.id, req.user!.role);
    return res.status(200).json({ status: 'success', data: { registration: reg } });
  });

  static getByEvent = asyncHandler(async (req: Request, res: Response) => {
    const list = await RegistrationsService.getRegistrationsByEvent(
      req.params.eventId,
      req.user!.id,
      req.user!.role
    );
    return res.status(200).json({ status: 'success', data: { registrations: list } });
  });

  static getMy = asyncHandler(async (req: Request, res: Response) => {
    const { page, limit } = parsePagination(req.query, { defaultLimit: 10, maxLimit: 100 });
    const result = await RegistrationsService.getMyRegistrations(req.user!.id, page, limit);
    return res.status(200).json({
      status: 'success',
      data: { registrations: result.registrations, total: result.total, page: result.page },
    });
  });

  static submitReference = asyncHandler(async (req: Request, res: Response) => {
    const payment = await RegistrationsService.submitPaymentReference(
      req.params.id,
      req.user!.id,
      req.body.reference
    );
    return res.status(200).json({ status: 'success', data: { payment } });
  });

  static verifyPayment = asyncHandler(async (req: Request, res: Response) => {
    const { reference, status } = req.body;
    const reg = await RegistrationsService.verifyPayment(
      req.params.id,
      reference,
      status,
      req.user!.id,
      req.user!.role
    );
    return res.status(200).json({ status: 'success', data: { registration: reg } });
  });
}
