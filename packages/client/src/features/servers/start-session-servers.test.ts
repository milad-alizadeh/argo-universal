import { describe, expect, it } from 'vitest';
import type { AppServer } from './app-server';
import { chooseStartServer, startServerOptions } from './start-session-servers';

const ownId = 'server-device';

const miniId = 'mini-key';

const studioId = 'studio-key';

const own: AppServer = {
  id: ownId,
  name: 'This computer',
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
      held: new Set([ownId, miniId, studioId]),
    });

    expect(options.map(({ value }) => value)).toEqual([
      ownId,
      miniId,
      studioId,
    ]);
    expect(options.map(({ label }) => label)).toEqual([
      'This computer',
      'Mac mini',
      'Studio',
    ]);
  });

  it('leaves out a paired Server the App holds no Connection to', () => {
    const options = startServerOptions({
      servers: [own, mini, studio],
      lookingAt: ownId,
      held: new Set([ownId, studioId]),
    });

    expect(options.map(({ value }) => value)).toEqual([ownId, studioId]);
  });

  it('keeps the looked-at Server listed even while its Connection is not held yet', () => {
    const options = startServerOptions({
      servers: [own, mini],
      lookingAt: miniId,
      held: new Set([ownId]),
    });

    expect(options.map(({ value }) => value)).toEqual([ownId, miniId]);
  });
});

describe('choosing a Server', () => {
  it('moves the App to another Server and starts New Session there', () => {
    expect(chooseStartServer(miniId, ownId)).toEqual({
      look: miniId,
    });
  });

  it('does nothing for the Server the App is already looking at', () => {
    expect(chooseStartServer(miniId, miniId)).toBeUndefined();
  });
});
