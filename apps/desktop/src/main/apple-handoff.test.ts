import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { followContinuedActivities } from './apple-handoff';
import { followPage, PageInbox } from './page-inbox';

const place = { version: 1, serverId: 'server-id', path: '/scheduled' };

interface Continued {
  page: EventEmitter;
  inbox: PageInbox<unknown>;
  sent: unknown[];
  windowsShown: () => number;
  // What macOS emits; says whether the App took the activity.
  arrive: (type: string, userInfo: unknown) => boolean;
}

function continued(): Continued {
  const app = new EventEmitter();
  const page = new EventEmitter();
  const sent: unknown[] = [];
  const inbox = new PageInbox<unknown>((value) => sent.push(value));
  const showWindow = vi.fn<() => void>();
  followPage(page, inbox);
  followContinuedActivities(app, { inbox, showWindow });

  const arrive = (type: string, userInfo: unknown): boolean => {
    const preventDefault = vi.fn<() => void>();
    app.emit('continue-activity', { preventDefault }, type, userInfo);

    return preventDefault.mock.calls.length > 0;
  };

  return {
    page,
    inbox,
    sent,
    windowsShown: () => showWindow.mock.calls.length,
    arrive,
  };
}

describe('followContinuedActivities', () => {
  it('holds an activity that arrives before the window is ready, then delivers it once', () => {
    const { inbox, sent, windowsShown, arrive } = continued();

    expect(arrive('dev.argo.app.place', place)).toBe(true);
    expect(sent).toEqual([]);
    expect(windowsShown()).toBe(1);

    inbox.listen();
    inbox.listen();

    expect(sent).toEqual([place]);
  });

  it('delivers at once to a page that is listening', () => {
    const { inbox, sent, arrive } = continued();
    inbox.listen();

    arrive('dev.argo.app.place', place);

    expect(sent).toEqual([place]);
  });

  it('holds an activity that arrives after the window closed, until the next page listens', () => {
    const { page, inbox, sent, arrive } = continued();
    inbox.listen();

    page.emit('destroyed');
    arrive('dev.argo.app.place', place);

    expect(sent).toEqual([]);

    inbox.listen();

    expect(sent).toEqual([place]);
  });

  it('leaves another kind of activity to the system', () => {
    const { inbox, sent, windowsShown, arrive } = continued();
    inbox.listen();

    expect(arrive('NSUserActivityTypeBrowsingWeb', {})).toBe(false);
    expect(sent).toEqual([]);
    expect(windowsShown()).toBe(0);
  });
});
