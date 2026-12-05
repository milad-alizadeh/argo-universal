import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { redirectSystemPath } from '../app/+native-intent';
import { rememberSessionRoute } from './session-relaunch';

vi.mock('@/lib/pair-link', () => import('../lib/pair-link'));

vi.mock('expo-linking', () => ({ createURL: () => 'argo:///' }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() },
}));

const root = 'argo:///';
const saved = '/sessions/session-42?server=paired-server';
const launch = (path: string, initial = true) => {
  const intent = { path, initial };
  return redirectSystemPath(intent);
};

beforeEach(() => {
  vi.mocked(AsyncStorage.getItem).mockImplementation(async (key) =>
    key === 'last-session-route' ? saved : null,
  );
});

describe('iPhone Session relaunch', () => {
  it('opens the Session and its Server from a cold launch at the root', async () => {
    expect(await launch(root)).toBe(saved);
  });

  it('remembers the Session route and only its Server parameter', async () => {
    await rememberSessionRoute(saved + '&draft=unsaved');
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      'last-session-route',
      saved,
    );
  });

  it('clears the saved route after leaving the Session', async () => {
    await rememberSessionRoute('/sessions');
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith('last-session-route');
  });

  it('launches normally if the saved URL has no Server', async () => {
    vi.mocked(AsyncStorage.getItem).mockResolvedValue('/sessions/session-42');
    expect(await launch(root)).toBe(root);
  });

  it('honors an explicit link to another Session at cold launch', async () => {
    const link = 'argo:///sessions/session-17?server=other-server';
    expect(await launch(link)).toBe(link);
  });

  it('leaves a link to the root alone while the App is open', async () => {
    expect(await launch(root, false)).toBe(root);
  });
});
