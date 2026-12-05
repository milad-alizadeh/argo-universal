import { beforeEach, describe, expect, it } from 'vitest';
import { createSessionRelaunch } from './session-relaunch';

const stored = new Map<string, string>();

const relaunch = createSessionRelaunch({
  getItem: async (key): Promise<string | null> => stored.get(key) ?? null,
  setItem: async (key, value): Promise<void> => {
    stored.set(key, value);
  },
  removeItem: async (key): Promise<void> => {
    stored.delete(key);
  },
});

const root = 'argo:///';

const saved = '/sessions/session-42?server=paired-server';

const launch = (path: string, initial = true): Promise<string> | string =>
  relaunch.launch(path, initial, () => root) ?? path;

beforeEach(() => stored.clear());

describe('iPhone Session relaunch', () => {
  it('opens the Session and its Server from a cold launch at the root', async () => {
    stored.set('last-session-route', saved);

    expect(await launch(root)).toBe(saved);
  });

  it('remembers the Session route and only its Server parameter', async () => {
    await relaunch.remember(saved + '&draft=unsaved');

    expect(await launch(root)).toBe(saved);
  });

  it('clears the saved route after leaving the Session', async () => {
    await relaunch.remember(saved);
    await relaunch.remember('/sessions');

    expect(await launch(root)).toBe(root);
  });

  it('launches normally if the saved URL has no Server', async () => {
    stored.set('last-session-route', '/sessions/session-42');

    expect(await launch(root)).toBe(root);
  });

  it('honors an explicit link to another Session at cold launch', async () => {
    await relaunch.remember(saved);

    const link = 'argo:///sessions/session-17?server=other-server';

    expect(await launch(link)).toBe(link);
  });

  it('leaves a link to the root alone while the App is open', async () => {
    await relaunch.remember(saved);

    expect(await launch(root, false)).toBe(root);
  });
});
