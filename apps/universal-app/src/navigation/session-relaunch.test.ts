import { beforeEach, describe, expect, it, vi } from 'vitest';
import { redirectSystemPath } from '../app/+native-intent';
import { rememberSessionRoute } from './session-relaunch';

vi.mock('@/lib/pair-link', () => import('../lib/pair-link'));

vi.mock('expo-linking', () => ({ createURL: () => 'argo:///' }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
const storage = vi.hoisted(() => new Map<string, string>());

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      storage.set(key, value);
    },
    removeItem: async (key: string) => {
      storage.delete(key);
    },
  },
}));

const root = 'argo:///';
const saved = '/sessions/session-42?server=paired-server';
const launch = (path: string, initial = true) => {
  const intent = { path, initial };
  return redirectSystemPath(intent);
};

beforeEach(() => storage.clear());

describe('iPhone Session relaunch', () => {
  it('opens the Session and its Server from a cold launch at the root', async () => {
    storage.set('last-session-route', saved);
    expect(await launch(root)).toBe(saved);
  });

  it('remembers the Session route and only its Server parameter', async () => {
    await rememberSessionRoute(saved + '&draft=unsaved');
    expect(await launch(root)).toBe(saved);
  });

  it('clears the saved route after leaving the Session', async () => {
    await rememberSessionRoute(saved);
    await rememberSessionRoute('/sessions');
    expect(await launch(root)).toBe(root);
  });

  it('launches normally if the saved URL has no Server', async () => {
    storage.set('last-session-route', '/sessions/session-42');
    expect(await launch(root)).toBe(root);
  });

  it('honors an explicit link to another Session at cold launch', async () => {
    await rememberSessionRoute(saved);
    const link = 'argo:///sessions/session-17?server=other-server';
    expect(await launch(link)).toBe(link);
  });

  it('leaves a link to the root alone while the App is open', async () => {
    await rememberSessionRoute(saved);
    expect(await launch(root, false)).toBe(root);
  });
});
