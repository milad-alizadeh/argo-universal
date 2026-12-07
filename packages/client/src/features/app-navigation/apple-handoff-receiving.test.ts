import { EventEmitter } from 'node:events';
import type { AppleHandoffUserInfo } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import {
  type ContinuedActivitySource,
  receiveContinuedPlaces,
} from './apple-handoff-receiving';
import { refuseContinuedPlace } from './open-outcome';

const place = { version: 1, serverId: 'server-id', path: '/scheduled' };

const later = { ...place, path: '/settings' };

interface Native {
  heard: AppleHandoffUserInfo[];
  // What iOS does with a continued activity: the module keeps it and says one arrived.
  arrive: (userInfo: AppleHandoffUserInfo) => void;
  listen: () => () => void;
  // What the App does while it holds no Server.
  listenWithoutServer: () => () => void;
  refusals: string[];
}

function native(): Native {
  const module = new EventEmitter();
  const held = new Map<string, AppleHandoffUserInfo>();
  const heard: AppleHandoffUserInfo[] = [];
  const refusals: string[] = [];

  const source: ContinuedActivitySource = {
    takeContinued: (activityType) => {
      const userInfo = held.get(activityType) ?? null;
      held.delete(activityType);

      return userInfo;
    },
    addListener: (event, listener) => {
      module.on(event, listener);

      return { remove: () => void module.off(event, listener) };
    },
  };

  return {
    heard,
    arrive: (userInfo) => {
      held.set('dev.argo.app.place', userInfo);
      module.emit('onContinue');
    },
    listen: () =>
      receiveContinuedPlaces(source, (userInfo) => void heard.push(userInfo)),
    listenWithoutServer: () =>
      receiveContinuedPlaces(source, (userInfo) =>
        refuseContinuedPlace(userInfo, (message) => refusals.push(message)),
      ),
    refusals,
  };
}

describe('receiveContinuedPlaces', () => {
  it('opens the place that started the App, held until the App asks', () => {
    const { heard, arrive, listen } = native();

    arrive(place);
    listen();

    expect(heard).toEqual([place]);
  });

  it('opens each place that arrives while the App runs, once', () => {
    const { heard, arrive, listen } = native();
    listen();

    arrive(place);
    arrive(later);

    expect(heard).toEqual([place, later]);
  });

  it('opens a place once, however often the App listens again', () => {
    const { heard, arrive, listen } = native();
    arrive(place);

    listen()();
    listen();

    expect(heard).toEqual([place]);
  });

  it('leaves a place that arrives while nothing listens for the next listener', () => {
    const { heard, arrive, listen } = native();
    listen()();

    arrive(place);
    expect(heard).toEqual([]);

    listen();

    expect(heard).toEqual([place]);
  });

  it('refuses a place that reaches an App with no Server', () => {
    const { arrive, listenWithoutServer, refusals } = native();
    arrive(place);

    listenWithoutServer();

    expect(refusals).toEqual(['That link is for another Server.']);
  });

  it('never opens a refused place after a Pairing', () => {
    const { heard, arrive, listen, listenWithoutServer } = native();
    arrive(place);
    listenWithoutServer()();

    listen();

    expect(heard).toEqual([]);
  });

  it('refuses user info that is no place as one it cannot open', () => {
    const { arrive, listenWithoutServer, refusals } = native();
    listenWithoutServer();

    arrive({});

    expect(refusals).toEqual(['That link is not one Argo can open.']);
  });
});
