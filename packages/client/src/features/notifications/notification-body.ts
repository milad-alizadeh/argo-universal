import type { NotificationEvent } from '@repo/contracts';

export const notificationBody = (event: NotificationEvent): string =>
  event.kind === 'turn_ended' ? 'Turn ended' : 'Needs your input';
