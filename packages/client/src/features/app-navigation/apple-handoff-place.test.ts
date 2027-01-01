import type { AppleHandoffPlace } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import { appleHandoffPlace } from './apple-handoff-place';

const ids = new Map([
  ['server-device', 'mac-id'],
  ['mini-key', 'mini-id'],
]);

const sender = {
  serverHandle: 'server-device',
  serverIdOf: (handle: string): string | undefined => ids.get(handle),
};

const shown = (href: string): AppleHandoffPlace | undefined =>
  appleHandoffPlace({ ...sender, href });

const onMac = (path: string): AppleHandoffPlace => ({
  version: 1,
  serverId: 'mac-id',
  path,
});

describe('what is offered', () => {
  it.each([
    '/',
    '/sessions',
    '/scheduled',
    '/scheduled/s1?childId=c1',
    '/settings',
    '/settings/accounts',
    '/settings/accounts/a1',
    '/settings/agent-access',
    '/settings/agents',
    '/settings/agents/codex',
    '/settings/composer',
    '/settings/connection',
    '/settings/conversation',
    '/settings/devices',
    '/settings/mcp-servers',
    '/settings/mcp-servers/sentry',
    '/settings/notifications',
    '/settings/plugins',
    '/settings/plugins/github',
    '/settings/plugins/slots/session%2Frow',
    '/settings/projects',
    '/settings/projects/argo?projectId=p-1',
    '/settings/projects/new',
    '/settings/servers',
    '/plugins/github/prs',
    '/plugins/github/prs/repo/12?sessionId=s1&projectId=p-1',
  ])('offers %s on the Looked-at Server', (href) => {
    expect(shown(href)).toEqual(onMac(href));
  });

  const composer = '/settings/composer';

  it('offers a Session on the Server its route names, without the handle', () => {
    expect(shown('/sessions/s1?server=mini-key&request=r1')).toEqual({
      version: 1,
      serverId: 'mini-id',
      path: '/sessions/s1?request=r1',
    });
  });

  it('offers a Session route with no handle on the Looked-at Server', () => {
    expect(shown('/sessions/s1')).toEqual(onMac('/sessions/s1'));
  });

  it('offers a Server page on that Server, without the handle', () => {
    expect(shown('/settings/servers/mini-key')).toEqual({
      version: 1,
      serverId: 'mini-id',
      path: '/settings/servers/[id]',
    });
  });

  it('leaves unsent text and the way back behind', () => {
    expect(
      shown(
        '/sessions/new?projectId=p-1&draft=secret&returnTo=%2Fsettings%3Fserver%3Dx',
      ),
    ).toEqual(onMac('/sessions/new?projectId=p-1'));
  });

  it('offers the Plugin page under an in-memory Row detail', () => {
    expect(shown('/plugins/github/prs?row=3')).toEqual(
      onMac('/plugins/github/prs'),
    );
  });

  it.each([
    '/pair',
    '/pair?invite=ticket',
    '/settings/servers/add',
    // Opening it starts the Plugin, and a handed-off place only navigates.
    '/settings/plugins/sign-in/github?page=%2Fsign-in',
    '/open/mac-id/settings',
    '/storybook',
    '/story-stack/a',
    '/story-stack/a/b',
    '/nowhere',
    '/plugins/%2E%2E/pair',
    '/plugins/x\\..\\..\\pair',
    '/settings/servers/add/',
    '/pair/',
  ])('offers nothing for %j', (href) => {
    expect(shown(href)).toBeUndefined();
  });

  // A section's list built under a page carries that page's params, here a Server's handle.
  it.each([
    ['/settings?id=mini-key', '/settings'],
    ['/settings/servers?id=mini-key', '/settings/servers'],
  ])('never carries the handle %s holds', (href, path) => {
    expect(shown(href)).toEqual(onMac(path));
  });

  it('offers nothing for a pushed Screen with nothing offered before it', () => {
    expect(shown('/screen/1')).toBeUndefined();
  });

  it.each(['/screen/1', '/sheet/1'])(
    'keeps offering the Screen under the pushed Screen %s',
    (href) => {
      const previous = shown(composer);

      expect(appleHandoffPlace({ ...sender, href, previous })).toEqual(
        onMac(composer),
      );
    },
  );

  it('offers nothing with no Server', () => {
    expect(
      appleHandoffPlace({
        ...sender,
        href: '/sessions',
        serverHandle: undefined,
      }),
    ).toBeUndefined();
  });

  it('offers nothing until the Server has said which one it is', () => {
    expect(shown('/sessions/s1?server=unknown-key')).toBeUndefined();
  });
});
