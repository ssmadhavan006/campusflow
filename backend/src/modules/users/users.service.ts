import { prisma } from '../../config/db';
import { logAudit } from '../../utils/audit';
import { AUTH_USER_SELECT } from '../../utils/userSelect';
import { ForbiddenError, NotFoundError } from '../../utils/errors';

export class UsersService {
  static async updateProfile(
    userId: string,
    data: Partial<{
      name: string;
      rollNumber: string;
      department: string;
      class: string;
      section: string;
      emailNotificationsEnabled: boolean;
    }>
  ) {
    const updated = await prisma.user.update({
      where: { id: userId },
      data,
      select: AUTH_USER_SELECT,
    });

    await logAudit(userId, 'USER_UPDATE_PROFILE', 'User', userId, data);

    return updated;
  }

  /**
   * Returns notifications along with `total` and `unread` so the client bell menu
   * can drive both its badge count and "load more" pagination without extra requests.
   */
  static async getNotifications(userId: string, page = 1, limit = 5) {
    const take = Math.min(Math.max(limit, 1), 50);
    const currentPage = Math.max(page, 1);
    const skip = (currentPage - 1) * take;

    const [notifications, total, unread] = await Promise.all([
      prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      prisma.notification.count({ where: { userId } }),
      prisma.notification.count({ where: { userId, read: false } }),
    ]);

    return { notifications, total, unread, page: currentPage };
  }

  static async markAllNotificationsAsRead(userId: string) {
    const { count } = await prisma.notification.updateMany({
      where: { userId, read: false },
      data: { read: true },
    });
    return { updated: count };
  }

  static async markNotificationAsRead(notificationId: string, userId: string) {
    const notification = await prisma.notification.findUnique({ where: { id: notificationId } });
    if (!notification) throw new NotFoundError('Notification not found.');
    if (notification.userId !== userId) throw new ForbiddenError('Not authorized.');

    return prisma.notification.update({
      where: { id: notificationId },
      data: { read: true },
    });
  }
}
