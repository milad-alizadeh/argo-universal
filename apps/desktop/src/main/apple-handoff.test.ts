import { EventEmitter } from 'node:events';
import type { AppleHandoffPlace, AppleHandoffUserInfo } from '@repo/contracts';
import { describe, expect, it, vi } from 'vitest';
import {
  followContinuedActivities,
  followOfferedPlace,
  followOfferingPage,
} from './apple-handoff';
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
  it('holds an activity that arrives before the window is ready', () => {
    const { sent, arrive } = continued();

    expect(arrive(activityType, place)).toBe(true);
    expect(sent).toEqual([]);
  });

  it('delivers a held activity once, however often the page listens', () => {
    const { inbox, sent, arrive } = continued();
    arrive(activityType, place);

    inbox.listen();
    inbox.listen();

    expect(sent).toEqual([place]);
  });

  it('shows the window for a continued activity', () => {
    const { windowsShown, arrive } = continued();

    arrive(activityType, place);

    expect(windowsShown()).toBe(1);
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

interface Offered {
  // What macOS was told, in order: the user info set as the current activity, or `null` when it was cleared.
  told: (AppleHandoffPlace | null)[];
  report: (place: AppleHandoffPlace | null) => void;
  focus: () => void;
  blur: () => void;
  page: EventEmitter;
}

function offered(): Offered {
  const window = new EventEmitter();
  const page = new EventEmitter();
  const told: (AppleHandoffPlace | null)[] = [];
  let focused = true;

  const offer = followOfferedPlace({
    setUserActivity: (type, userInfo) => {
      expect(type).toBe(activityType);
      told.push(userInfo);
    },
    invalidateCurrentActivity: () => void told.push(null),
    isWindowFocused: () => focused,
    onWindowFocus: (listener) => void window.on('focus', listener),
  });

  followOfferingPage(page, offer.withdraw);

  return {
    told,
    page,
    report: offer.report,
    focus: () => {
      focused = true;
      window.emit('focus');
    },
    blur: () => {
      focused = false;
    },
  };
}

describe('followOfferedPlace', () => {
  const scheduled: AppleHandoffPlace = {
    version: 1,
    serverId: 'server-id',
    path: '/scheduled',
  };

  const settings: AppleHandoffPlace = { ...scheduled, path: '/settings' };

  it('offers the place the focused window shows', () => {
    const { told, report } = offered();

    report(scheduled);

    expect(told).toEqual([scheduled]);
  });

  it('follows the window to its next place', () => {
    const { told, report } = offered();
    report(scheduled);

    report(settings);

    expect(told).toEqual([scheduled, settings]);
  });

  it('offers a place reported to an unfocused window once it is focused', () => {
    const { told, report, focus, blur } = offered();
    blur();

    report(scheduled);
    expect(told).toEqual([]);

    focus();

    expect(told).toEqual([scheduled]);
  });

  it('clears the offer when there is no place, focused or not', () => {
    const { told, report, focus, blur } = offered();
    report(scheduled);
    blur();

    report(null);
    focus();

    expect(told).toEqual([scheduled, null]);
  });

  it('clears the offer when the window closes', () => {
    const { told, page, report } = offered();
    report(scheduled);

    page.emit('destroyed');

    expect(told).toEqual([scheduled, null]);
  });

  it('offers nothing to a focus after the window closed', () => {
    const { told, page, report, focus } = offered();
    report(scheduled);
    page.emit('destroyed');

    focus();

    expect(told).toEqual([scheduled, null]);
  });

  it('clears the offer when the window loads a new document', () => {
    const { told, page, report } = offered();
    report(scheduled);

    page.emit('did-navigate');

    expect(told).toEqual([scheduled, null]);
  });

  // `will-navigate` cancels a navigation after it started, and the page that offered the place stays.
  it('keeps the offer when a navigation is cancelled', () => {
    const { told, page, report } = offered();
    report(scheduled);

    page.emit('did-start-navigation', {
      isMainFrame: true,
      isSameDocument: false,
    });

    expect(told).toEqual([scheduled]);
  });

  it('keeps the offer through a move between Screens', () => {
    const { told, page, report } = offered();
    report(scheduled);

    page.emit('did-navigate-in-page');

    expect(told).toEqual([scheduled]);
  });
});
