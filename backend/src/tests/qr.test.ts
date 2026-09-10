import { generateQRToken, verifyQRToken, isWithinScanWindow } from '../utils/qr';

/**
 * These cover the ticket rules that broke the core flow before: a token minted at
 * registration had a 24-hour mint-time expiry, so any student registering more than a
 * day ahead arrived at the gate with a ticket the scanner rejected. Validity now
 * belongs to the event's clock, and these tests pin that down.
 *
 * No database is involved, so they run anywhere.
 */

const EVENT_ID = '11111111-1111-1111-1111-111111111111';
const REGISTRATION_ID = '22222222-2222-2222-2222-222222222222';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

describe('ticket tokens', () => {
  it('round-trips a freshly minted token', () => {
    const token = generateQRToken(EVENT_ID, REGISTRATION_ID);
    const decoded = verifyQRToken(token);

    expect(decoded).not.toBeNull();
    expect(decoded!.eventId).toBe(EVENT_ID);
    expect(decoded!.registrationId).toBe(REGISTRATION_ID);
  });

  it('still verifies a token minted long before the event', () => {
    // The regression that made check-in unusable: verification used to reject any
    // token older than 24 hours, so registering more than a day ahead produced a dead
    // ticket. Mint one 60 days in the past and confirm it still verifies today.
    const realNow = Date.now;
    Date.now = () => realNow() - 60 * DAY;
    const oldToken = generateQRToken(EVENT_ID, REGISTRATION_ID);
    Date.now = realNow;

    const decoded = verifyQRToken(oldToken);
    expect(decoded).not.toBeNull();
    expect(decoded!.registrationId).toBe(REGISTRATION_ID);
  });

  it('rejects a token with a tampered payload', () => {
    const token = generateQRToken(EVENT_ID, REGISTRATION_ID);
    const [, registrationId, timestamp, signature] = token.split('.');
    const forged = ['33333333-3333-3333-3333-333333333333', registrationId, timestamp, signature].join('.');

    expect(verifyQRToken(forged)).toBeNull();
  });

  it('rejects a token with a tampered signature', () => {
    const token = generateQRToken(EVENT_ID, REGISTRATION_ID);
    const [eventId, registrationId, timestamp, signature] = token.split('.');
    const flipped = signature.startsWith('a') ? `b${signature.slice(1)}` : `a${signature.slice(1)}`;

    expect(verifyQRToken([eventId, registrationId, timestamp, flipped].join('.'))).toBeNull();
  });

  it('rejects malformed input rather than throwing', () => {
    expect(verifyQRToken('')).toBeNull();
    expect(verifyQRToken('not-a-token')).toBeNull();
    expect(verifyQRToken('a.b.c')).toBeNull();
    expect(verifyQRToken('a.b.c.d.e')).toBeNull();
    // Non-hex signature: the constant-time compare must not blow up on it.
    expect(verifyQRToken(`${EVENT_ID}.${REGISTRATION_ID}.${Date.now()}.zzzz`)).toBeNull();
  });
});

describe('scan window', () => {
  const eventStart = new Date('2026-03-10T10:00:00Z');
  const durationMinutes = 120;

  const at = (offsetMs: number) => new Date(eventStart.getTime() + offsetMs);

  it('accepts a scan during the event', () => {
    expect(isWithinScanWindow(eventStart, durationMinutes, at(30 * 60 * 1000)).ok).toBe(true);
  });

  it('accepts a scan shortly before doors open', () => {
    expect(isWithinScanWindow(eventStart, durationMinutes, at(-2 * HOUR)).ok).toBe(true);
  });

  it('accepts a scan just after the event ends', () => {
    // 2h event + 1h after its end is still inside the 12h grace window.
    expect(isWithinScanWindow(eventStart, durationMinutes, at(3 * HOUR)).ok).toBe(true);
  });

  it('rejects a scan long before the event, with a reason', () => {
    const result = isWithinScanWindow(eventStart, durationMinutes, at(-3 * DAY));
    expect(result.ok).toBe(false);
    expect((result as { reason: string }).reason).toMatch(/opens at/i);
  });

  it('rejects a scan long after the event, with a reason', () => {
    const result = isWithinScanWindow(eventStart, durationMinutes, at(3 * DAY));
    expect(result.ok).toBe(false);
    expect((result as { reason: string }).reason).toMatch(/closed at/i);
  });

  it('accepts a ticket minted weeks before the event it belongs to', () => {
    // The end-to-end version of the regression: register far in advance, scan on the
    // day. Both halves have to agree for a real student to get through the gate.
    const token = generateQRToken(EVENT_ID, REGISTRATION_ID);
    expect(verifyQRToken(token)).not.toBeNull();

    const eventTwoMonthsOut = new Date(Date.now() + 60 * DAY);
    const duringThatEvent = new Date(eventTwoMonthsOut.getTime() + 10 * 60 * 1000);
    expect(isWithinScanWindow(eventTwoMonthsOut, 60, duringThatEvent).ok).toBe(true);
  });
});
