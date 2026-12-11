import { Request, Response } from 'express';
import { z } from 'zod';
import { ODService } from './od.service';
import { asyncHandler, NotFoundError } from '../../utils/errors';
import { parsePagination } from '../../utils/pagination';

export const RevokeODSchema = z.object({
  body: z.object({
    reason: z
      .string()
      .trim()
      .min(3, 'Revocation reason must be at least 3 characters')
      .max(200, 'Revocation reason cannot exceed 200 characters'),
  }),
});

export class ODController {
  static verify = asyncHandler(async (req: Request, res: Response) => {
    const result = await ODService.verifyODLetter(req.params.verificationId);
    if (!result.found) {
      throw new NotFoundError('No OD letter matches that verification ID.');
    }
    return res.status(200).json({ status: 'success', data: { letter: result } });
  });

  static approve = asyncHandler(async (req: Request, res: Response) => {
    const result = await ODService.approveEventAndGenerateODs(req.params.eventId, req.user!);
    return res.status(200).json({ status: 'success', data: result });
  });

  static download = asyncHandler(async (req: Request, res: Response) => {
    const pdfBuffer = await ODService.renderODLetterPdf(
      req.params.verificationId,
      req.user!.id,
      req.user!.role
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="OD_${req.params.verificationId}.pdf"`);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('ETag', `"od-${req.params.verificationId}"`);
    return res.send(pdfBuffer);
  });

  static getMy = asyncHandler(async (req: Request, res: Response) => {
    const { page, limit } = parsePagination(req.query, { defaultLimit: 10, maxLimit: 100 });
    const result = await ODService.getMyODs(req.user!.id, page, limit);
    return res.status(200).json({
      status: 'success',
      data: { odLetters: result.odLetters, total: result.total, page: result.page },
    });
  });

  static getByEvent = asyncHandler(async (req: Request, res: Response) => {
    const ods = await ODService.getEventODs(req.params.eventId, req.user!.id, req.user!.role);
    return res.status(200).json({ status: 'success', data: { odLetters: ods } });
  });

  static downloadConsolidated = asyncHandler(async (req: Request, res: Response) => {
    const pdfBuffer = await ODService.getConsolidatedODPDF(
      req.params.eventId,
      req.user!.id,
      req.user!.role
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=consolidated_od_${req.params.eventId}.pdf`);
    return res.send(pdfBuffer);
  });

  static revoke = asyncHandler(async (req: Request, res: Response) => {
    const odLetter = await ODService.revokeOD(
      req.params.verificationId,
      req.user!.id,
      req.user!.role,
      req.body.reason
    );
    return res.status(200).json({ status: 'success', data: { odLetter } });
  });
}
