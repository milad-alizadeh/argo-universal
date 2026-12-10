import { afterAll, describe, expect, it, vi } from 'vitest';
import './suppress-resize-observer-loop-error.web.ts';

const windowErrorListeners = vi.hoisted(() => {
  const listeners: Array<(event: Event) => void> = [];
  vi.stubGlobal('window', {
    addEventListener: (_type: string, handler: (event: Event) => void) => {
      listeners.push(handler);
    },
  });

  return listeners;
});

afterAll(() => {
  vi.unstubAllGlobals();
});

interface DispatchedEventSpies {
  preventDefault: ReturnType<typeof vi.spyOn>;
  stopImmediatePropagation: ReturnType<typeof vi.spyOn>;
}

function dispatchWindowError(props?: {
  error?: unknown;
  message?: string;
}): DispatchedEventSpies {
  const event = Object.assign(new Event('error'), props);
  const preventDefault = vi.spyOn(event, 'preventDefault');
  const stopImmediatePropagation = vi.spyOn(event, 'stopImmediatePropagation');

  for (const listener of windowErrorListeners) {
    listener(event);
  }

  return { preventDefault, stopImmediatePropagation };
}

describe('suppress-resize-observer-loop-error.web', () => {
  it('registers a capture-phase window error listener', () => {
    expect(windowErrorListeners.length).toBeGreaterThan(0);
  });

  it('does not throw for a resource error that has no message', () => {
    expect(() => dispatchWindowError()).not.toThrow();
  });

  it('ignores resource errors without a message', () => {
    const { preventDefault, stopImmediatePropagation } = dispatchWindowError();

    expect(preventDefault).not.toHaveBeenCalled();
    expect(stopImmediatePropagation).not.toHaveBeenCalled();
  });

  it('suppresses ResizeObserver loop errors with a null error', () => {
    const { preventDefault, stopImmediatePropagation } = dispatchWindowError({
      error: null,
      message: 'ResizeObserver loop completed with undelivered notifications.',
    });

    expect(preventDefault).toHaveBeenCalledOnce();
    expect(stopImmediatePropagation).toHaveBeenCalledOnce();
  });

  it('ignores errors that carry an Error instance', () => {
    const { preventDefault, stopImmediatePropagation } = dispatchWindowError({
      error: new Error('ResizeObserver loop'),
      message: 'ResizeObserver loop',
    });

    expect(preventDefault).not.toHaveBeenCalled();
    expect(stopImmediatePropagation).not.toHaveBeenCalled();
  });
});
