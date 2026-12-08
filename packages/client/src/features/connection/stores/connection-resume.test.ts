import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type Connection,
  type ConnectionState,
  isDown,
  offlineDelayMs,
  resumeGraceMs,
  showsBanner,
} from './connection';
import { type FakeLink, fakeLink } from './connection.mocks.ts';

let link: FakeLink;

let connection: Connection;

// Every state the Connection passed through, in order.
let seen: ConnectionState[];

beforeEach(() => {
  vi.useFakeTimers();
  link = fakeLink();
  connection = link.connection;
  seen = [];
  connection.subscribe(() => seen.push(connection.state()));
  link.open();
});

afterEach(() => {
  connection.stop();
  vi.useRealTimers();
});

const bannerShown = (): boolean => seen.some(showsBanner);

// iOS closes the WebSocket while the App is suspended in the background.
function suspend(forMs: number): void {
  connection.background();
  link.lose();
  vi.advanceTimersByTime(forMs);
}

describe('a Connection lost while the App is in the background', () => {
  it('shows no banner when it reopens after the App returns', () => {
    suspend(60_000);

    connection.foreground();
    vi.advanceTimersByTime(resumeGraceMs - 1);
    link.open();

    expect(bannerShown()).toBe(false);
    expect(connection.state()).toBe('open');
  });

  it('is down to the cache while it waits to reopen', () => {
    suspend(1_000);

    expect(isDown(connection.state())).toBe(true);
  });

  it('shows no banner when iOS reports the close only after the App returns', () => {
    connection.background();
    connection.foreground();
    link.lose();
    vi.advanceTimersByTime(resumeGraceMs - 1);
    link.open();

    expect(bannerShown()).toBe(false);
  });

  it('shows Reconnecting once the reconnect takes longer than the grace', () => {
    suspend(60_000);

    connection.foreground();
    vi.advanceTimersByTime(resumeGraceMs);

    expect(connection.state()).toBe('reconnecting');
  });

  it('goes offline when it stays lost the offline delay past the grace', () => {
    suspend(60_000);

    connection.foreground();
    vi.advanceTimersByTime(resumeGraceMs + offlineDelayMs);

    expect(connection.state()).toBe('offline');
  });

  it('shows Reconnecting for a late close that does not reopen within the grace', () => {
    connection.background();
    connection.foreground();
    vi.advanceTimersByTime(resumeGraceMs - 1_000);
    link.lose();

    vi.advanceTimersByTime(999);
    expect(bannerShown()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(connection.state()).toBe('reconnecting');
  });
});

describe('a Connection lost in the foreground', () => {
  it('shows Reconnecting at once', () => {
    link.lose();

    expect(connection.state()).toBe('reconnecting');
  });

  it('shows Reconnecting at once once the grace after returning has passed', () => {
    connection.background();
    connection.foreground();
    vi.advanceTimersByTime(resumeGraceMs);

    link.lose();

    expect(connection.state()).toBe('reconnecting');
  });
});
