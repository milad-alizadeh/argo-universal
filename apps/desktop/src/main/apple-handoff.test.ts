import { EventEmitter } from 'node:events';
import type { AppleHandoffUserInfo } from '@repo/contracts';
import { describe, expect, it, vi } from 'vitest';
import { followContinuedActivities } from './apple-handoff';
import { followPage, PageInbox } from './page-inbox';

const place = { version: 1, serverId: 'server-id', path: '/scheduled' };

const activityType = 'dev.argo.app.place';

interface Continued {
  page: EventEmitter;
  inbox: PageInbox<AppleHandoffUserInfo>;
  sent: AppleHandoffUserInfo[];
  windowsShown: () => number;
  // What macOS emits; says whether the App took the activity.
  arrive: (type: string, userInfo: AppleHandoffUserInfo) => boolean;
}

function continued(): Continued {
  const app = new EventEmitter();
  const page = new EventEmitter();
  const sent: AppleHandoffUserInfo[] = [];

  const inbox = new PageInbox<AppleHandoffUserInfo>((value) =>
    sent.push(value),
  );

  const showWindow = vi.fn<() => void>();
  followPage(page, inbox);
  followContinuedActivities(
    (listener) => void app.on('continue-activity', listener),
    { inbox, showWindow },
  );

  const arrive = (type: string, userInfo: AppleHandoffUserInfo): boolean => {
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

    expect(arrive(activityType, place)).toBe(true);
    expect(sent).toEqual([]);
    expect(windowsShown()).toBe(1);

    inbox.listen();
    inbox.listen();

    expect(sent).toEqual([place]);
  });

  it('delivers at once to a page that is listening', () => {
    const { inbox, sent, arrive } = continued();
    inbox.listen();

    arrive(activityType, place);

    expect(sent).toEqual([place]);
  });

  it('holds an activity that arrives after the window closed, until the next page listens', () => {
    const { page, inbox, sent, arrive } = continued();
    inbox.listen();

    page.emit('destroyed');
    arrive(activityType, place);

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
