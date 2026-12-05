import { expect, it } from 'vitest';
import { notificationRequestKind } from './notification-request';

it('resolves the tapped Input request without selecting a newer request', () => {
  const feed = {
    pendingPermission: { requestId: 'permission' },
    pendingElicitation: { requestId: 'elicitation' },
  };

  expect(notificationRequestKind(feed, 'permission')).toBe('permission');
  expect(notificationRequestKind(feed, 'elicitation')).toBe('elicitation');
  expect(notificationRequestKind(feed, 'previous')).toBeUndefined();
});
