import { prisma } from '../config/db';
import { sendEmail } from './email';

interface NotifyOptions {
  /** Send an email in addition to the in-app notification (subject to user preference). Default false. */
  email?: boolean;
}

type RealtimeEmitter = (userId: string, event: string, payload: unknown) => void;

let realtimeEmitter: RealtimeEmitter | null = null;

export function setRealtimeNotificationEmitter(emitter: RealtimeEmitter | null): void {
  realtimeEmitter = emitter;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function notifyUser(
  userId: string,
  title: string,
  message: string,
  options: NotifyOptions = {}
) {
  const notification = await prisma.notification.create({
    data: { userId, title, message },
  });

  realtimeEmitter?.(userId, 'notification:new', notification);

  if (options.email) {
    // Fire-and-forget: never let slow/unavailable SMTP delivery block the calling request.
    (async () => {
      try {
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: { email: true, name: true, emailNotificationsEnabled: true },
        });

        if (user?.emailNotificationsEnabled) {
          await sendEmail(
            user.email,
            title,
            message,
            `<p>Hi ${escapeHtml(user.name)},</p><p>${escapeHtml(message)}</p>`
          );
        }
      } catch (err) {
        console.error(`[NOTIFY_EMAIL_ERROR] Failed to email user ${userId}:`, err);
      }
    })();
  }

  return notification;
}
