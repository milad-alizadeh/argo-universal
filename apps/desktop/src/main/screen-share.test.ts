import { expect, it, vi } from 'vitest';
import {
  answerScreenShareRequests,
  type ScreenSharePort,
} from './screen-share';

interface FakePort {
  port: ScreenSharePort;
  request: () => ReturnType<typeof vi.fn>;
  lock: () => void;
  tellLocked: ReturnType<typeof vi.fn>;
}

// What main registered on the port.
interface Heard {
  fallback?: Parameters<ScreenSharePort['onFallbackRequest']>[0];
  locked?: () => void;
}

// A port that holds what main registered, so a test can play a fallback request or a lock.
function fakePort(): FakePort {
  const heard: Heard = {};

  const tellLocked = vi.fn<() => void>();

  return {
    port: {
      onFallbackRequest: (listener) => {
        heard.fallback = listener;
      },
      onLock: (listener) => {
        heard.locked = listener;
      },
      tellLocked,
    },
    request: () => {
      const refuse = vi.fn<() => void>();
      heard.fallback?.(refuse);

      return refuse;
    },
    lock: () => heard.locked?.(),
    tellLocked,
  };
}

it('refuses a share the system picker did not ask for', () => {
  const fake = fakePort();
  answerScreenShareRequests(fake.port);

  expect(fake.request()).toHaveBeenCalledOnce();
});

it('tells the page when the screen locks, which ends its share', () => {
  const fake = fakePort();
  answerScreenShareRequests(fake.port);

  fake.lock();

  expect(fake.tellLocked).toHaveBeenCalledOnce();
});
