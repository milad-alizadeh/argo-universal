import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { showSystemAlert, type SystemAlert } from './system-alert';

const alert = {
  id: 'alert',
  title: 'Session finished',
  body: 'Turn ended',
  silent: true,
};

// Answers `show()` the way macOS answers Electron.
function systemAlert(answer: (emitter: EventEmitter) => void): SystemAlert {
  const emitter = new EventEmitter();

  return Object.assign(emitter, { show: () => answer(emitter) });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

it('says an alert was shown once the system shows it', async () => {
  const shown = showSystemAlert({
    alert,
    create: () => systemAlert((emitter) => emitter.emit('show')),
    clicked: vi.fn<() => void>(),
    log: vi.fn<(line: string) => void>(),
  });

  await expect(shown).resolves.toEqual({ shown: true });
});

it('says why macOS refused an alert, and logs it', async () => {
  const log = vi.fn<(line: string) => void>();

  const shown = showSystemAlert({
    alert,
    create: () =>
      systemAlert((emitter) =>
        emitter.emit(
          'failed',
          {},
          'The operation couldn’t be completed. (UNErrorDomain error 1.)',
        ),
      ),
    clicked: vi.fn<() => void>(),
    log,
  });

  await expect(shown).resolves.toEqual({
    shown: false,
    reason: 'The operation couldn’t be completed. (UNErrorDomain error 1.)',
  });
  expect(log).toHaveBeenCalledWith(
    'Notification alert not shown: The operation couldn’t be completed. (UNErrorDomain error 1.)',
  );
});

it('counts a system that never answers as not shown', async () => {
  const shown = showSystemAlert({
    alert,
    create: () => systemAlert(() => {}),
    clicked: vi.fn<() => void>(),
    log: vi.fn<(line: string) => void>(),
    timeoutMs: 100,
  });

  await vi.advanceTimersByTimeAsync(100);

  await expect(shown).resolves.toEqual({
    shown: false,
    reason: 'The system did not answer',
  });
});

it('opens what the alert routes to when it is clicked', async () => {
  const clicked = vi.fn<() => void>();
  let emitter: EventEmitter | undefined;

  await showSystemAlert({
    alert,
    create: () =>
      systemAlert((shown) => {
        emitter = shown;
        shown.emit('show');
      }),
    clicked,
    log: vi.fn<(line: string) => void>(),
  });
  emitter?.emit('click');

  expect(clicked).toHaveBeenCalledOnce();
});
