import { prisma } from '../config/db';
import { RegistrationsService } from '../modules/registrations/registrations.service';
import { EventsService } from '../modules/events/events.service';

const UNPAID_HOLD_MS = 15 * 60 * 1000;
const HOLD_SWEEP_INTERVAL_MS = 2 * 60 * 1000;
const LIFECYCLE_SWEEP_INTERVAL_MS = 5 * 60 * 1000;
const REMINDER_SWEEP_INTERVAL_MS = 60 * 60 * 1000;
const TOKEN_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
const REMINDER_WINDOW_MS = 24 * 60 * 60 * 1000;

type Timer = ReturnType<typeof setInterval>;

const timers: Timer[] = [];

async function runWithAdvisoryLock(name: string, task: () => Promise<unknown>) {
  await prisma.$transaction(
    async (tx) => {
      const [{ acquired }] = await tx.$queryRaw<[{ acquired: boolean }]>`
        SELECT pg_try_advisory_xact_lock(hashtext(${name})) AS acquired
      `;
      if (!acquired) return;
      await task();
    },
    { timeout: 60000 }
  );
}

function schedule(name: string, intervalMs: number, task: () => Promise<unknown>) {
  const run = () => {
    runWithAdvisoryLock(name, task).catch((err) => console.error(`[JOB_ERROR] ${name} failed:`, err));
  };

  const timer = setInterval(run, intervalMs);
  timer.unref();
  timers.push(timer);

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

  schedule('cleanup-expired-auth-tokens', TOKEN_CLEANUP_INTERVAL_MS, () =>
    prisma.authToken.deleteMany({ where: { expiresAt: { lt: new Date() } } })
  );

  console.log('[JOBS] Background sweeps started (holds, lifecycle, reminders, auth-tokens).');
}

export function stopScheduledJobs() {
  while (timers.length) {
    clearInterval(timers.pop()!);
  }
}
