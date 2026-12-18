import { v4 as uuidv4 } from 'uuid';
import { NotificationRecord, TABLE_NAMES } from '@warmreach/shared';
import { putItem, listAll, updateItem } from '../repositories/baseRepo';
import { emitDomainEvent, publishSnsAlert } from './awsIntegrations';

export async function createNotification(params: {
  recipientId: string;
  title: string;
  message: string;
  type: NotificationRecord['type'];
  relatedResourceId?: string;
  sendSns?: boolean;
}): Promise<NotificationRecord> {
  const notification: NotificationRecord = {
    notificationId: `NTF-${uuidv4()}`,
    recipientId: params.recipientId,
    title: params.title,
    message: params.message,
    type: params.type,
    read: false,
    relatedResourceId: params.relatedResourceId,
    timestamp: new Date().toISOString(),
  };

  await putItem(TABLE_NAMES.Notifications, notification);
  await emitDomainEvent(`notification.${params.type.toLowerCase()}`, {
    notificationId: notification.notificationId,
    recipientId: notification.recipientId,
    relatedResourceId: notification.relatedResourceId,
  });

  if (params.sendSns) {
    await publishSnsAlert(`WarmReach: ${params.title}`, params.message);
  }

  return notification;
}

export async function getNotificationsForUser(userId: string): Promise<NotificationRecord[]> {
  const all = await listAll<NotificationRecord>(TABLE_NAMES.Notifications);
  return all
    .filter((n) => n.recipientId === userId)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export async function markNotificationRead(notificationId: string, userId: string): Promise<void> {
  await updateItem(
    TABLE_NAMES.Notifications,
    { notificationId },
    'SET #r = :t',
    { ':t': true, ':uid': userId },
    { '#r': 'read' },
    'recipientId = :uid'
  );
}

export async function markAllNotificationsRead(userId: string): Promise<number> {
  const items = await getNotificationsForUser(userId);
  const unread = items.filter((n) => !n.read);
  for (const n of unread) {
    await updateItem(
      TABLE_NAMES.Notifications,
      { notificationId: n.notificationId },
      'SET #r = :t',
      { ':t': true },
      { '#r': 'read' }
    );
  }
  return unread.length;
}
