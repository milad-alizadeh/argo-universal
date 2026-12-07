import type { Href } from 'expo-router';
import { describe, expect, it } from 'vitest';
import {
  appleHandoffOutcome,
  appleHandoffPlace,
  ReceivedAppleHandoffPlace,
} from './apple-handoff-place';
import { type OpenLinkOutcome, openLinkOutcome } from './open-link-outcome';

const ownId = 'mac-id';

const ownHandle = 'server-device';

const otherId = 'mini-id';

const otherHandle = 'mini-key';

const composer = '/settings/composer';

const newSession = '/sessions/new';

const sessionPath = '/sessions/s1';

const sessions = '/sessions';

// A Mac looking at its Own Server, which also holds a Paired Server.
const mac = {
  serverId: ownId,
  serverHandle: ownHandle,
  otherServers: new Map([[otherId, otherHandle]]),
};

const received = (
  path: string,
  serverId = ownId,
  version = 1,
): OpenLinkOutcome => appleHandoffOutcome({ version, serverId, path }, mac);

const open = (href: Href): OpenLinkOutcome => ({ status: 'open', href });

const look = (href: Href): OpenLinkOutcome => ({
  status: 'look',
  serverId: otherHandle,
  href,
});

const session = (server: string): Href => ({
  pathname: '/sessions/[id]',
  params: { id: 's1', server },
});

describe('a place on the Looked-at Server', () => {
  it.each([
    sessions,
    `${newSession}?projectId=p-1`,
    composer,
    '/settings/projects/argo?projectId=p-1',
    '/plugins/github/prs/repo/12?sessionId=s1',
  ])('opens %s', (path) => {
    expect(received(path)).toEqual(open(path));
  });

  it('puts this App’s own handle into a Session route', () => {
    expect(received(sessionPath)).toEqual(open(session(ownHandle)));
  });

  it('keeps the request a Session route points at', () => {
    expect(received(`${sessionPath}?request=r1`)).toEqual(
      open({
        pathname: '/sessions/[id]',
        params: { id: 's1', server: 'server-device', request: 'r1' },
      }),
    );
  });

  it('puts this App’s own handle into a Server’s page', () => {
    expect(received('/settings/servers/[id]')).toEqual(
      open(`/settings/servers/${ownHandle}`),
    );
  });

  it('replaces a handle in a received Server page’s path', () => {
    expect(received('/settings/servers/their-key')).toEqual(
      open(`/settings/servers/${ownHandle}`),
    );
  });

  it('never takes the sender’s way back or a list’s carried handle', () => {
    expect(received(`${composer}?returnTo=%2Fpair`)).toEqual(open(composer));
    expect(received('/settings/servers?id=their-key')).toEqual(
      open('/settings/servers'),
    );
  });

  it('never takes a handle or unsent text from the sender', () => {
    expect(received(`${sessionPath}?server=theirs`)).toEqual(
      open(session(ownHandle)),
    );
    expect(received(`${newSession}?draft=text&server=theirs`)).toEqual(
      open(newSession),
    );
  });
});

describe('a place on another held Server', () => {
  it.each([
    [composer, composer],
    [newSession, newSession],
    ['/settings/servers/[id]', '/settings/servers/mini-key'],
  ])('looks at that Server, then opens %s', (path, href) => {
    expect(received(path, otherId)).toEqual(look(href));
  });

  // The Session's page looks at the Server its route names, as for a Screen link.
  it('opens a Session by this App’s handle for that Server', () => {
    expect(received(sessionPath, otherId)).toEqual(open(session(otherHandle)));
  });

  it('waits to learn the other Servers', () => {
    expect(
      appleHandoffOutcome(
        { version: 1, serverId: otherId, path: sessions },
        { ...mac, otherServers: undefined },
      ),
    ).toEqual({ status: 'loading' });
  });
});

describe('a place a phone sends for the Mac’s Own Server', () => {
  it('opens on the Own Server, though the phone holds it as a Paired Server', () => {
    const place = appleHandoffPlace({
      href: `${sessionPath}?server=mac-key-on-phone`,
      serverHandle: 'mac-key-on-phone',
      serverIdOf: () => ownId,
    });

    expect(appleHandoffOutcome(place, mac)).toEqual(open(session(ownHandle)));
  });
});

describe('a place on a Server this App does not hold', () => {
  it('is refused as a Screen link for that Server is', () => {
    const link = openLinkOutcome({
      ...mac,
      link: '/open/elsewhere/settings',
      stray: false,
      projects: [],
    });

    expect(received('/settings', 'elsewhere')).toEqual(link);
    expect(link).toMatchObject({ status: 'refused' });
  });
});

describe('a place this App does not know', () => {
  it.each([
    '/a-later-screen',
    '/pair?invite=ticket',
    '/settings/servers/add',
    '/screen/1',
    '/storybook',
    '/open/mac-id/settings',
    '/plugins/%2E%2E/pair',
    'https://example.com',
    // The router's URL parser turns `\` into `/` and drops tabs and newlines before it resolves `..`.
    '/plugins/x\\..\\..\\pair?invite=t',
    '/plugins/.\t./pair?invite=t',
    '/plugins/.\n./pair?invite=t',
    '/plugins/x\\..\\..\\open\\srv\\settings',
    '/plugins/x/.. ',
    '/settings/servers/add/',
  ])('opens that Server’s Sessions for %j', (path) => {
    expect(received(path)).toEqual(open(sessions));
    expect(received(path, otherId)).toEqual(look(sessions));
  });

  it('opens that Server’s Sessions for an unknown format version', () => {
    expect(received('/settings', ownId, 2)).toEqual(open(sessions));
  });

  it.each([[undefined], [{}], [{ version: 1, path: sessions }]])(
    'refuses %j, which names no Server',
    (userInfo) => {
      const place = ReceivedAppleHandoffPlace.safeParse(userInfo).data;

      expect(appleHandoffOutcome(place, mac)).toMatchObject({
        status: 'refused',
      });
    },
  );
});
