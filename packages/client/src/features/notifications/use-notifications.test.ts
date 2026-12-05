import { expect, it, vi } from 'vitest';
import {
  fakeNotificationClient,
  turnEnded,
} from '../../../mocks/notifications/notification-consumer.mocks';
import { useNotifications } from './use-notifications';

const localServerHandle = 'paired-server-handle';
const notification = turnEnded('second-turn', 'second-server-id');

vi.mock('react', () => ({
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => unknown) => effect(),
  useMemo: (factory: () => unknown) => factory(),
  useRef: (current: unknown) => ({ current }),
}));

vi.mock('#features/connection', () => ({
  useConnectionState: () => 'open',
  useResubscribeOnReconnect: () => undefined,
  useTRPCClient: () => fakeNotificationClient().client,
  useTRPC: () => ({
    notifications: {
      events: { subscriptionOptions: (input: { deliver: boolean }) => input },
    },
  }),
}));

vi.mock('#lib/product/server-scope', () => ({
  useServerScope: () => ({ id: localServerHandle }),
}));

vi.mock('#lib/product/navigation/navigation', () => ({}));

vi.mock('@trpc/tanstack-react-query', () => ({
  useSubscription: ({
    deliver,
    onData,
  }: {
    deliver: boolean;
    onData: (event: typeof notification) => void;
  }) => {
    if (deliver) onData(notification);
  },
}));

it('presents a finished Turn from a Server whose Session the iPhone is not showing', () => {
  const present = vi.fn(async () => true);

  useNotifications(null, vi.fn(), present);

  expect(present).toHaveBeenCalledWith(
    notification.notification,
    localServerHandle,
    'Turn ended',
  );
});
