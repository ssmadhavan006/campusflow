import { prisma } from '../../config/db';
import { logAudit } from '../../utils/audit';

export class UsersService {
  static async updateProfile(
    userId: string,
    data: Partial<{ name: string; rollNumber: string; department: string; class: string; section: string }>
  ) {
    const updated = await prisma.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        email: true,
        name: true,
        rollNumber: true,
        department: true,
        class: true,
        section: true,
        role: true,
        clubMembers: {
          select: {
            clubId: true,
            role: true
          }
        }
      },
    });

    await logAudit(userId, 'USER_UPDATE_PROFILE', 'User', userId, data);

    return updated;
  }

  /**
   * The bell menu pages through these and shows an unread count, so all three values
   * have to come back together — returning a bare array left the client's "load more"
   * with nothing to compare against.
   */
  static async getNotifications(userId: string, page = 1, limit = 5) {
    const take = Math.min(Math.max(limit, 1), 50);
    const skip = (Math.max(page, 1) - 1) * take;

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

    return { notifications, total, unread, page: Math.max(page, 1) };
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
    if (!notification) throw new Error('Notification not found.');
    if (notification.userId !== userId) throw new Error('Not authorized.');

    return prisma.notification.update({
      where: { id: notificationId },
      data: { read: true },
    });
  }
}
