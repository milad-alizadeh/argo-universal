import type { RequestListener } from 'node:http';
import { createServer, type Server } from 'node:https';
import { fixtureTls } from './fixture-tls';

export type FixtureHttpsServer = { server: Server; port: number };

// An HTTPS server on this computer with the throwaway certificate. Its caller decides when it closes.
export async function fixtureHttpsServer(
  listener: RequestListener,
): Promise<FixtureHttpsServer> {
  const server = createServer(await fixtureTls(), listener);

  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));

  const address = server.address();

  if (address === null || typeof address === 'string')
    throw new Error('Server is not listening on a port');

  return { server, port: address.port };
}
