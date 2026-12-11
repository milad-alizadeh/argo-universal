import type { NotificationEvent } from '@repo/contracts';

export const notificationBody = (kind: NotificationEvent['kind']): string =>
  kind === 'turn_ended' ? 'Turn ended' : 'Needs your input';
