import { describe, expect, it } from 'vitest';
import { ownServerId as ownId, ownServerName } from '#lib/product/server-scope';
import type { AppServer } from './app-server';
import { startServerOptions } from './start-session-servers';

const miniId = 'mini-key';

const studioId = 'studio-key';

const own: AppServer = {
  id: ownId,
  name: ownServerName,
  serverDevice: true,
};

const mini: AppServer = {
  id: miniId,
  name: 'Mac mini',
  serverDevice: false,
};

const studio: AppServer = {
  id: studioId,
  name: 'Studio',
  serverDevice: false,
};

describe('the Servers New Session can start a Session on', () => {
  it('lists the looked-at Server and every other Server the App holds a Connection to, in the App order', () => {
    const options = startServerOptions({
      servers: [own, mini, studio],
      lookingAt: miniId,
      connectedIds: new Set([ownId, miniId, studioId]),
    });

    expect(options.map(({ value }) => value)).toEqual([
      ownId,
      miniId,
      studioId,
    ]);
    expect(options.map(({ label }) => label)).toEqual([
      ownServerName,
      'Mac mini',
      'Studio',
    ]);
  });

  it('leaves out a paired Server the App holds no Connection to', () => {
    const options = startServerOptions({
      servers: [own, mini, studio],
      lookingAt: ownId,
      connectedIds: new Set([ownId, studioId]),
    });

    expect(options.map(({ value }) => value)).toEqual([ownId, studioId]);
  });

  it('keeps the looked-at Server listed even while its Connection is not held yet', () => {
    const options = startServerOptions({
      servers: [own, mini],
      lookingAt: miniId,
      connectedIds: new Set([ownId]),
    });

    expect(options.map(({ value }) => value)).toEqual([ownId, miniId]);
  });
});
