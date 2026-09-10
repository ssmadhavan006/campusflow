import { RegistrationsService } from '../modules/registrations/registrations.service';
import { EventsService } from '../modules/events/events.service';

/**
 * Background sweeps.
 *
 * This codebase has no job queue, and for a single-instance college deployment it does
 * not need one — these are cheap, idempotent, and safe to miss a tick. They are
 * gathered here (rather than scattered through index.ts) so the schedule is readable
 * in one place, and so tests can invoke the underlying services directly.
 *
 * If CampusFlow is ever run multi-instance, every sweep below would run once per
 * instance. Each is written to be idempotent, so the failure mode is duplicated work
 * rather than incorrect data — but at that point they belong behind a real scheduler
 * with leader election.
 */

/** How long an unpaid hold keeps a seat before it is released back to the waitlist. */
export const UNPAID_HOLD_MS = 15 * 60 * 1000; // 15 minutes

/** How often to look for expired holds. Well under the hold itself, so the effective
 *  release time lands close to the 15-minute promise. */
const HOLD_SWEEP_INTERVAL_MS = 2 * 60 * 1000; // 2 minutes

/** How often to advance event statuses past their scheduled start/end. */
const LIFECYCLE_SWEEP_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

/** How often to look for events needing a reminder, and how far ahead to look. */
const REMINDER_SWEEP_INTERVAL_MS = 60 * 60 * 1000; // hourly
const REMINDER_WINDOW_MS = 24 * 60 * 60 * 1000; // events starting within 24h

type Timer = ReturnType<typeof setInterval>;

const timers: Timer[] = [];

/** Runs a sweep now and on an interval, never letting a failure kill the process. */
function schedule(name: string, intervalMs: number, task: () => Promise<unknown>) {
  const run = () => {
    task().catch((err) => console.error(`[JOB_ERROR] ${name} failed:`, err));
  };

  const timer = setInterval(run, intervalMs);
  // Don't hold the event loop open on shutdown.
  timer.unref();
  timers.push(timer);

  // Run once at boot so a restart immediately reconciles anything missed while down.
  run();
}

export function startScheduledJobs() {
  schedule('expire-unpaid-holds', HOLD_SWEEP_INTERVAL_MS, () =>
    RegistrationsService.expireStalePending(UNPAID_HOLD_MS)
  );

  schedule('advance-event-lifecycle', LIFECYCLE_SWEEP_INTERVAL_MS, () =>
    EventsService.advanceLifecycle()
  );

  schedule('event-reminders', REMINDER_SWEEP_INTERVAL_MS, () =>
    EventsService.sendUpcomingEventReminders(REMINDER_WINDOW_MS)
  );

  console.log('[JOBS] Background sweeps started (holds, lifecycle, reminders).');
}

export function stopScheduledJobs() {
  while (timers.length) {
    clearInterval(timers.pop()!);
  }
}
