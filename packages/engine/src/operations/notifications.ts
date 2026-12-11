import type { Notifications } from '../notifications';
import type { OperationImplementations } from './operations';

export function createNotificationOperations(
  notifications: Notifications,
): Pick<OperationImplementations, 'notifications.test'> {
  return { 'notifications.test': () => notifications.test() };
}
