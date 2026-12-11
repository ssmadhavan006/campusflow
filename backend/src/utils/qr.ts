import crypto from 'crypto';
import { env } from '../config/env';

/**
 * Ticket tokens are minted once at registration time as permanent printable tickets.
 * Validity is bound to the event's schedule (enforced via `isWithinScanWindow`), not
 * mint time, because students commonly register weeks ahead.
 */
const TOKEN_PARTS = 4;
const SCAN_WINDOW_OPENS_BEFORE_MS = 12 * 60 * 60 * 1000;
const SCAN_WINDOW_CLOSES_AFTER_MS = 12 * 60 * 60 * 1000;

export const generateQRToken = (eventId: string, registrationId: string): string => {
  const timestamp = Date.now().toString();
  const payload = `${eventId}.${registrationId}.${timestamp}`;
  const signature = crypto
    .createHmac('sha256', env.QR_SECRET)
    .update(payload)
    .digest('hex');
  return `${payload}.${signature}`;
};

export const verifyQRToken = (
  qrToken: string
): { eventId: string; registrationId: string; timestamp: number } | null => {
  try {
    const parts = qrToken.split('.');
    if (parts.length !== TOKEN_PARTS) return null;

    const [eventId, registrationId, timestamp, signature] = parts;
    const payload = `${eventId}.${registrationId}.${timestamp}`;
    const expectedSignature = crypto
      .createHmac('sha256', env.QR_SECRET)
      .update(payload)
      .digest('hex');

    const provided = Buffer.from(signature, 'hex');
    const expected = Buffer.from(expectedSignature, 'hex');
    if (provided.length !== expected.length) return null;
    if (!crypto.timingSafeEqual(provided, expected)) return null;

    const parsedTimestamp = parseInt(timestamp, 10);
    if (Number.isNaN(parsedTimestamp)) return null;

    return { eventId, registrationId, timestamp: parsedTimestamp };
  } catch {
    return null;
  }
};

export const getScanWindowBounds = (eventDate: Date, durationMinutes: number) => {
  const opensAt = new Date(eventDate.getTime() - SCAN_WINDOW_OPENS_BEFORE_MS);
  const endsAt = new Date(eventDate.getTime() + durationMinutes * 60 * 1000);
  const closesAt = new Date(endsAt.getTime() + SCAN_WINDOW_CLOSES_AFTER_MS);
  return { opensAt, endsAt, closesAt };
};

export const isWithinScanWindow = (
  eventDate: Date,
  durationMinutes: number,
  now: Date = new Date()
): { ok: true } | { ok: false; reason: string } => {
  const { opensAt, closesAt } = getScanWindowBounds(eventDate, durationMinutes);

  if (now < opensAt) {
    return {
      ok: false,
      reason: `Check-in for this event opens at ${opensAt.toLocaleString()}.`,
    };
  }
  if (now > closesAt) {
    return {
      ok: false,
      reason: `Check-in for this event closed at ${closesAt.toLocaleString()}.`,
    };
  }
  return { ok: true };
};
