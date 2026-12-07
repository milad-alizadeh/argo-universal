import { productName } from '@repo/contracts/product-identity';
import type { Href } from 'expo-router';
import { describe, expect, it } from 'vitest';
import {
  type AppleHandoffPlace,
  appleHandoffPlaceOffered,
  appleHandoffPlaceOutcome,
  appleHandoffPlaceVersion,
  isAppleHandoffPlace,
} from './apple-handoff-place';
import { notThisServerMessage } from './open-link-outcome';

const miniId = 'mini-id';

const ownHandle = 'server-device';

const laptopId = 'laptop-id';

const laptopKey = 'laptop-key';

const sessionPath = '/sessions/s1';

const pairedHandle = 'mini-paired';

// The Session route as the App addresses it, with the receiver's own handle for the Server.
const sessionOn = (handle: string): Href => ({
  pathname: '/sessions/[id]',
  params: { id: 's1', server: handle },
});

const sessionsPath = '/sessions';

const settingsPath = '/settings/notifications';

const projectPath = '/settings/projects/argo?projectId=p-1';

const servers = {
  serverId: miniId,
  serverHandle: ownHandle,
  otherServers: new Map<string, string>(),
};

const holdingTheLaptop = {
  ...servers,
  otherServers: new Map([[laptopId, laptopKey]]),
};

describe('the place an App offers', () => {
  it('offers the shown route on the Looked-at Server', () => {
    expect(
      appleHandoffPlaceOffered({ paths: [settingsPath], servers }),
    ).toEqual({
      version: appleHandoffPlaceVersion,
      serverId: miniId,
      path: settingsPath,
    });
  });

  it.each([
    '/',
    sessionsPath,
    sessionPath,
    '/scheduled',
    '/scheduled/sch-1',
    '/plugins/github/prs/repo/12',
    '/settings',
    '/settings/agents',
    '/settings/agents/claude',
    projectPath,
    '/settings/projects/new',
    '/settings/servers/add',
    '/settings/plugins/slots/github%2Fprs',
  ])('offers %s', (path) => {
    expect(appleHandoffPlaceOffered({ paths: [path], servers })?.path).toBe(
      path,
    );
  });

  it('names the Server a Session route names, not the one this App looks at', () => {
    expect(
      appleHandoffPlaceOffered({
        paths: [`${sessionPath}?server=${laptopKey}`],
        servers: holdingTheLaptop,
      }),
    ).toEqual({
      version: appleHandoffPlaceVersion,
      serverId: laptopId,
      path: sessionPath,
    });
  });

  it("takes the Server's handle out and leaves the other params", () => {
    expect(
      appleHandoffPlaceOffered({
        paths: [`${sessionPath}?request=r1&server=${ownHandle}`],
        servers,
      })?.path,
    ).toBe(`${sessionPath}?request=r1`);
  });

  it('offers a place this App reads back', () => {
    expect(
      isAppleHandoffPlace(
        appleHandoffPlaceOffered({ paths: [sessionPath], servers }),
      ),
    ).toBe(true);
  });
});

describe('a route Apple Handoff never offers', () => {
  it.each([
    '/pair',
    '/open/mini-id/session/s1',
    '/screen/3',
    '/storybook',
    '/story-stack/session-row',
    '/story-stack/session-row/wide',
    `${sessionsPath}/new?server=${ownHandle}&draft=half-typed`,
    '/nowhere',
  ])('offers nothing at %s', (path) => {
    expect(
      appleHandoffPlaceOffered({ paths: [path], servers }),
    ).toBeUndefined();
  });
});

describe('an App with no Server', () => {
  it('offers nothing, so no place can arrive that will not open', () => {
    expect(
      appleHandoffPlaceOffered({
        paths: [sessionsPath],
        servers: { ...servers, serverId: undefined },
      }),
    ).toBeUndefined();
  });
});

describe('a pushed in-memory Screen', () => {
  it('offers the Screen under it, so the place is one a route answers', () => {
    expect(
      appleHandoffPlaceOffered({
        paths: [projectPath, '/screen/3'],
        servers,
      })?.path,
    ).toBe(projectPath);
  });

  it('offers nothing when the Screen under it never travels', () => {
    expect(
      appleHandoffPlaceOffered({ paths: ['/pair', '/screen/3'], servers }),
    ).toBeUndefined();
  });
});

describe('a place that arrives from another Device', () => {
  const place: AppleHandoffPlace = {
    version: appleHandoffPlaceVersion,
    serverId: miniId,
    path: settingsPath,
  };

  it('opens the route on the Server the App is looking at', () => {
    expect(appleHandoffPlaceOutcome(place, servers)).toEqual({
      status: 'open',
      href: settingsPath,
    });
  });

  it("opens a Session by this App's own handle for that Server", () => {
    expect(
      appleHandoffPlaceOutcome({ ...place, path: sessionPath }, servers),
    ).toEqual({
      status: 'open',
      href: sessionOn(ownHandle),
    });
  });

  it('looks at another Server the App holds, then opens the route there', () => {
    expect(
      appleHandoffPlaceOutcome(
        { ...place, serverId: laptopId },
        holdingTheLaptop,
      ),
    ).toEqual({ status: 'look', serverId: laptopKey, href: settingsPath });
  });

  it("opens a Session on another held Server by that Server's handle", () => {
    expect(
      appleHandoffPlaceOutcome(
        { ...place, serverId: laptopId, path: sessionPath },
        holdingTheLaptop,
      ),
    ).toEqual({
      status: 'open',
      href: sessionOn(laptopKey),
    });
  });

  it("opens on the Mac's Own Server what the phone offered for its Paired Server", () => {
    const phone = {
      serverId: 'phone-id',
      serverHandle: 'phone-own',
      otherServers: new Map([[miniId, pairedHandle]]),
    };

    expect(
      appleHandoffPlaceOutcome(
        appleHandoffPlaceOffered({
          paths: [`${sessionPath}?server=${pairedHandle}`],
          servers: phone,
        }),
        servers,
      ),
    ).toEqual({
      status: 'open',
      href: sessionOn(ownHandle),
    });
  });

  it('refuses a place for a Server the App does not hold', () => {
    expect(
      appleHandoffPlaceOutcome({ ...place, serverId: 'nobody' }, servers),
    ).toEqual({ status: 'refused', message: notThisServerMessage });
  });

  it('waits until the App has asked every Server it holds', () => {
    expect(
      appleHandoffPlaceOutcome(
        { ...place, serverId: laptopId },
        { ...servers, otherServers: undefined },
      ),
    ).toEqual({ status: 'loading' });
  });
});

describe('a place this build cannot land on', () => {
  const place = {
    version: appleHandoffPlaceVersion,
    serverId: miniId,
  } satisfies Omit<AppleHandoffPlace, 'path'>;

  it("opens the Server's Sessions for a route this App does not know", () => {
    expect(
      appleHandoffPlaceOutcome({ ...place, path: '/gadgets/42' }, servers),
    ).toEqual({ status: 'open', href: sessionsPath });
  });

  it('opens the Sessions of the other Server after looking at it', () => {
    expect(
      appleHandoffPlaceOutcome(
        { ...place, serverId: laptopId, path: '/gadgets/42' },
        holdingTheLaptop,
      ),
    ).toEqual({ status: 'look', serverId: laptopKey, href: sessionsPath });
  });

  it('opens Sessions rather than Pairing for a route that never travels', () => {
    expect(
      appleHandoffPlaceOutcome({ ...place, path: '/pair' }, servers),
    ).toEqual({ status: 'open', href: sessionsPath });
  });

  it('refuses the place no build of this App wrote', () => {
    expect(appleHandoffPlaceOutcome(undefined, servers)).toEqual({
      status: 'refused',
      message: `That place is not one ${productName} can open.`,
    });
  });
});

describe('what a continued activity carried', () => {
  it.each([
    {
      version: appleHandoffPlaceVersion + 1,
      serverId: miniId,
      path: sessionsPath,
    },
    { version: 'one', serverId: miniId, path: sessionsPath },
    { version: appleHandoffPlaceVersion, serverId: miniId, path: 'sessions' },
    { serverId: miniId, path: sessionsPath },
    { version: appleHandoffPlaceVersion, serverId: '', path: sessionsPath },
    'a place',
    undefined,
  ])('is no place this build knows, in %j', (carried) => {
    expect(isAppleHandoffPlace(carried)).toBe(false);
  });
});
