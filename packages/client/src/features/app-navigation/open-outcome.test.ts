import type { AppleHandoffUserInfo } from '@repo/contracts';
import type { Href } from 'expo-router';
import { describe, expect, it } from 'vitest';
import type { ServerFacts } from './open-link-outcome';
import { openContinuedPlace } from './open-outcome';

const facts: ServerFacts = {
  serverId: 'laptop-id',
  serverHandle: 'laptop',
  otherServers: new Map([['studio-id', 'studio']]),
};

interface Shown {
  navigated: Href[];
  lookedAt: string[];
  refused: string[];
}

async function continued(
  userInfo: AppleHandoffUserInfo,
  readFacts: () => Promise<ServerFacts> = async () => facts,
): Promise<Shown> {
  const shown: Shown = { navigated: [], lookedAt: [], refused: [] };

  await openContinuedPlace(userInfo, readFacts, {
    navigate: (href) => void shown.navigated.push(href),
    lookAt: (serverId, go) => {
      shown.lookedAt.push(serverId);
      go?.();
    },
    refuse: (message) => void shown.refused.push(message),
  });

  return shown;
}

const scheduled = '/scheduled';

const place = (serverId: string): AppleHandoffUserInfo => ({
  version: 1,
  serverId,
  path: scheduled,
});

describe('openContinuedPlace', () => {
  it('opens a place on the Looked-at Server', async () => {
    expect(await continued(place('laptop-id'))).toEqual({
      navigated: [scheduled],
      lookedAt: [],
      refused: [],
    });
  });

  it('looks at another held Server before it opens the place', async () => {
    expect(await continued(place('studio-id'))).toEqual({
      navigated: [scheduled],
      lookedAt: ['studio'],
      refused: [],
    });
  });

  it('refuses a place on a Server the App does not hold', async () => {
    expect(await continued(place('unknown-id'))).toEqual({
      navigated: [],
      lookedAt: [],
      refused: ['That link is for another Server.'],
    });
  });

  it('says so when the Server cannot be read', async () => {
    const shown = await continued(place('laptop-id'), () =>
      Promise.reject(new Error('Not connected')),
    );

    expect(shown).toEqual({
      navigated: [],
      lookedAt: [],
      refused: ['Argo could not open that link.'],
    });
  });

  it('refuses user info that is no place', async () => {
    expect((await continued({})).refused).toEqual([
      'That link is not one Argo can open.',
    ]);
  });
});
