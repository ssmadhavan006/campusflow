import crypto from 'crypto';
import { env } from '../config/env';

/**
 * Ticket tokens are minted once, at registration time, and stored on the
 * Registration row. They are the student's permanent ticket: printable, screenshot-
 * able, and readable by the gate scanner with no network round-trip on the student's
 * side.
 *
 * They therefore MUST NOT carry a mint-time expiry — a student who registers a week
 * in advance (the normal case) would otherwise arrive at the gate with a token the
 * scanner rejects. Validity is instead bound to the *event's* schedule, enforced in
 * `AttendanceService.scanAttendance` via `isWithinScanWindow` below. The timestamp
 * stays in the payload for audit/debugging and to keep every token unique.
 */

const TOKEN_PARTS = 4;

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

    // Constant-time compare so a forged token can't be brute-forced byte by byte.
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

/** How early gates may start checking students in, before the event's start time. */
export const SCAN_WINDOW_OPENS_BEFORE_MS = 12 * 60 * 60 * 1000; // 12 hours
/** How long gates may keep checking students in, after the event's scheduled end. */
export const SCAN_WINDOW_CLOSES_AFTER_MS = 12 * 60 * 60 * 1000; // 12 hours

/**
 * A ticket is scannable only around the event it belongs to. This replaces the old
 * (broken) mint-time expiry: it is the event's clock that matters, not the moment the
 * student happened to register.
 */
export const isWithinScanWindow = (
  eventDate: Date,
  durationMinutes: number,
  now: Date = new Date()
): { ok: true } | { ok: false; reason: string } => {
  const opensAt = new Date(eventDate.getTime() - SCAN_WINDOW_OPENS_BEFORE_MS);
  const endsAt = new Date(eventDate.getTime() + durationMinutes * 60 * 1000);
  const closesAt = new Date(endsAt.getTime() + SCAN_WINDOW_CLOSES_AFTER_MS);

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
