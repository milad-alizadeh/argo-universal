import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { type LinkIdConnections, readKeptServerId } from './server-link-id';

// A Connection whose Server answers while `alive`, as one that died in the background does not.
interface Server {
  link: { alive: boolean };
  connections: LinkIdConnections;
}

function connectionTo(serverId: string): Server {
  const link = { alive: true };

  const query = async (): Promise<{ serverId: string }> => {
    if (!link.alive) throw new Error('WebSocket closed');

    return { serverId };
  };

  return {
    link,
    connections: new Map([
      ['mac-key', { client: { navigation: { server: { query } } } }],
    ]),
  };
}

describe('the id a Server gives its links', () => {
  it('is still read once its Connection has died', async () => {
    const queryClient = new QueryClient();
    const { link, connections } = connectionTo('mac-id');

    await readKeptServerId(queryClient, 'mac-key', connections);
    link.alive = false;

    await expect(
      readKeptServerId(queryClient, 'mac-key', connections),
    ).resolves.toEqual({ serverId: 'mac-id' });
  });
});
