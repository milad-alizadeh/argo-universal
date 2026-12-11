import { expect, test, vi } from 'vitest';
import { type AppPresence, whenActive } from './when-active';

type Listener = (state: string) => void;

type Presence = { app: AppPresence; become: Listener };

function presence(initial: string): Presence {
  let current = initial;
  const listeners = new Set<Listener>();

  return {
    app: {
      get currentState(): string {
        return current;
      },
      addEventListener: (_type, listener) => {
        listeners.add(listener);

        return { remove: (): void => void listeners.delete(listener) };
      },
    },
    become: (state): void => {
      current = state;

      for (const listener of listeners) listener(state);
    },
  };
}

test('runs at once while the App is on screen', () => {
  const run = vi.fn<() => void>();
  whenActive(presence('active').app, run);

  expect(run).toHaveBeenCalledOnce();
});

test('holds the work until the App is back on screen, then runs it once', () => {
  const { app, become } = presence('background');
  const run = vi.fn<() => void>();
  whenActive(app, run);
  become('inactive');

  expect(run).not.toHaveBeenCalled();

  become('active');
  become('background');
  become('active');

  expect(run).toHaveBeenCalledOnce();
});

test('drops held work when cancelled', () => {
  const { app, become } = presence('background');
  const run = vi.fn<() => void>();
  whenActive(app, run)();
  become('active');

  expect(run).not.toHaveBeenCalled();
});
