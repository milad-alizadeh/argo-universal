import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signalAppForeground } from './app-foreground';
import { resumeGraceMs, showsBanner } from './connection';
import { type FakeLink, fakeLink } from './connection.mocks.ts';

let link: FakeLink;

beforeEach(() => {
  vi.useFakeTimers();
  link = fakeLink();
  link.open();
});

afterEach(() => {
  link.connection.stop();
  vi.useRealTimers();
});

// The App goes to the background, its WebSocket closes, and it returns after a minute.
function suspendAndReturn(platform: 'ios' | 'web'): void {
  signalAppForeground([link.connection], false, platform);
  link.lose();
  vi.advanceTimersByTime(60_000);
  signalAppForeground([link.connection], true, platform);
}

describe('the App going to the background and back', () => {
  it('on a phone, leaves a WebSocket closed meanwhile off the banner', () => {
    suspendAndReturn('ios');

    expect(showsBanner(link.connection.state())).toBe(false);
  });

  it('on a phone, shows the banner once the reconnect overruns the grace', () => {
    suspendAndReturn('ios');
    vi.advanceTimersByTime(resumeGraceMs);

    expect(showsBanner(link.connection.state())).toBe(true);
  });

  it('on desktop, shows a loss while the window is out of focus', () => {
    suspendAndReturn('web');

    expect(showsBanner(link.connection.state())).toBe(true);
  });
});
