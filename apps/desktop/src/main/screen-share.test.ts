import { expect, it, vi } from 'vitest';
import { answerScreenShareRequests } from './screen-share';

const fakePort = (): {
  port: Parameters<typeof answerScreenShareRequests>[0];
  request: () => () => void;
  lock: () => void;
  tellLocked: ReturnType<typeof vi.fn>;
} => {
  let fallback: (refuse: () => void) => void = () => undefined;
  let locked: () => void = () => undefined;
  const tellLocked = vi.fn<() => void>();

  return {
    port: {
      onFallbackRequest: (listener) => {
        fallback = listener;
      },
      onLock: (listener) => {
        locked = listener;
      },
      tellLocked,
    },
    request: () => {
      const refuse = vi.fn<() => void>();
      fallback(refuse);

      return refuse;
    },
    lock: () => locked(),
    tellLocked,
  };
};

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
