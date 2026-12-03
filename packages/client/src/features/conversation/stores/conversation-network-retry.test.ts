import { expect, it, vi } from 'vitest';
import { retryOnConversationPathChange } from './conversation-network-retry';

it('expedites a waiting retry once when the iPhone gets a usable path', () => {
  const retry = vi.fn<() => void>();
  const path = retryOnConversationPathChange(retry);
  path('satisfied,wifi');
  path('unsatisfied');
  expect(retry).not.toHaveBeenCalled();

  path('satisfied,cellular');
  path('satisfied,cellular');
  expect(retry).toHaveBeenCalledTimes(1);
});
