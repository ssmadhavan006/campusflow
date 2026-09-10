import { Request, Response, NextFunction } from 'express';
import { ODService } from './od.service';
import fs from 'fs';
import { wrapError } from '../../utils/errors';

export class ODController {
  /** Public — no authentication. See ODService.verifyODLetter. */
  static async verify(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await ODService.verifyODLetter(req.params.verificationId);
      if (!result.found) {
        return res.status(404).json({
          status: 'fail',
          message: 'No OD letter matches that verification ID.',
        });
      }
      return res.status(200).json({ status: 'success', data: { letter: result } });
    } catch (error: any) {
      return next(wrapError(error));
    }
  }

  static async approve(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await ODService.approveEventAndGenerateODs(req.params.eventId, req.user!.id);
      return res.status(200).json({ status: 'success', data: result });
    } catch (error: any) {
      return next(wrapError(error));
    }
  }

  static async download(req: Request, res: Response, next: NextFunction) {
    try {
      const filePath = await ODService.getODLetterFilePath(
        req.params.verificationId,
        req.user!.id,
        req.user!.role
      );

      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ status: 'fail', message: 'PDF file not found on disk.' });
      }

      return res.download(filePath, `OD_${req.params.verificationId}.pdf`);
    } catch (error: any) {
      return next(wrapError(error));
    }
  }

  static async getMy(req: Request, res: Response, next: NextFunction) {
    try {
      const ods = await ODService.getMyODs(req.user!.id);
      return res.status(200).json({ status: 'success', data: { odLetters: ods } });
    } catch (error: any) {
      return next(error);
    }
  }

  static async getByEvent(req: Request, res: Response, next: NextFunction) {
    try {
      const ods = await ODService.getEventODs(req.params.eventId, req.user!.id, req.user!.role);
      return res.status(200).json({ status: 'success', data: { odLetters: ods } });
    } catch (error: any) {
      return next(wrapError(error));
    }
  }

  static async downloadConsolidated(req: Request, res: Response, next: NextFunction) {
    try {
      const pdfBuffer = await ODService.getConsolidatedODPDF(
        req.params.eventId,
        req.user!.id,
        req.user!.role
      );

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename=consolidated_od_${req.params.eventId}.pdf`);
      return res.send(pdfBuffer);
    } catch (error: any) {
      return next(wrapError(error));
    }
  }

  static async regenerateEvent(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await ODService.regenerateEventODs(req.params.eventId, req.user!.id, req.user!.role);
      return res.status(200).json({ status: 'success', data: result });
    } catch (error: any) {
      return next(wrapError(error));
    }
  }

  static async regenerateSingle(req: Request, res: Response, next: NextFunction) {
    try {
      const odLetter = await ODService.regenerateSingleOD(req.params.verificationId, req.user!.id, req.user!.role);
      return res.status(200).json({ status: 'success', data: { odLetter } });
    } catch (error: any) {
      return next(wrapError(error));
    }
  }

  static async revoke(req: Request, res: Response, next: NextFunction) {
    try {
      const odLetter = await ODService.revokeOD(req.params.verificationId, req.user!.id, req.user!.role);
      return res.status(200).json({ status: 'success', data: { odLetter } });
    } catch (error: any) {
      return next(wrapError(error));
    }
  }
}
