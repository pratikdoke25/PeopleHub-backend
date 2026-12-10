import type { NotificationPreference } from './entities/notification-preference.entity';
import type { Notification } from './entities/notification.entity';

export interface NotificationView {
  id: string;
  userId: string;
  category: string;
  title: string;
  body: string;
  targetId: string;
  readAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationPreferenceView {
  id: string;
  userId: string;
  emailEnabled: boolean;
  inAppEnabled: boolean;
  leaveUpdates: boolean;
  payrollUpdates: boolean;
  weeklyDigest: boolean;
  createdAt: string;
  updatedAt: string;
}

export const notificationView = (n: Notification): NotificationView => ({
  id: n.id,
  userId: n.userId,
  category: n.category,
  title: n.title,
  body: n.body,
  targetId: n.targetId,
  readAt: n.readAt ? n.readAt.toISOString() : null,
  createdAt: n.createdAt.toISOString(),
  updatedAt: n.updatedAt.toISOString(),
});

export const notificationListView = (items: Notification[]): NotificationView[] =>
  items.map(notificationView);

export const notificationPreferenceView = (
  pref: NotificationPreference,
): NotificationPreferenceView => ({
  id: pref.id,
  userId: pref.userId,
  emailEnabled: pref.emailEnabled,
  inAppEnabled: pref.inAppEnabled,
  leaveUpdates: pref.leaveUpdates,
  payrollUpdates: pref.payrollUpdates,
  weeklyDigest: pref.weeklyDigest,
  createdAt: pref.createdAt.toISOString(),
  updatedAt: pref.updatedAt.toISOString(),
});
