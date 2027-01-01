import type { PlayPorts } from '../play-ports';
import type { CheckoutApps, SimulatorsInput } from '../simulator-ports';
import type { PeachPool } from './peach-pool';
import type { Peach } from './peach-ports';

// Stands for the native build Peach does not need, wherever Play asks for one.
const noNativeBuild = 'peach';

/*
 * Play on Peach, which runs an app from its Metro and needs no native build: every build fits, installing one does nothing,
 * and opening the app hands Peach the Metro's port. The Runs and the way a discovered one is saved are the Checkout's own.
 */
export function peachPlay(
  cli: Peach,
  simulators: Pick<PeachPool, 'simOf'>,
  { runs, saver }: Pick<PlayPorts, 'runs' | 'saver'>,
): PlayPorts {
  // The apps still opening. The first open of an app takes minutes, and another Play of it joins the one under way.
  const opening = new Map<string, Promise<void>>();

  const open = async (udid: string, metroPort: number): Promise<void> => {
    const sim = simulators.simOf(udid);

    if (sim === undefined)
      throw new Error('The Peach simulator is not running.');

    const key = `${sim} ${metroPort}`;

    const opened =
      opening.get(key) ??
      cli.openApp(sim, metroPort).finally(() => opening.delete(key));

    opening.set(key, opened);
    await opened;
  };

  return {
    runs,
    saver,
    toolchain: {
      fingerprint: async () => noNativeBuild,
      environment: async () => noNativeBuild,
      build: async () => {
        throw new Error(
          'Peach runs an app from Metro, so there is no native build to make again.',
        );
      },
    },
    store: {
      cached: async () => noNativeBuild,
      keep: async () => {},
      installed: async () => void 0,
      markInstalled: async () => {},
      holder: async () => void 0,
      claimedBy: async () => void 0,
      claim: async () => {},
    },
    // Peach returns from opening an app once it has loaded, so an app that opened is connected.
    metro: { connected: async ({ timeoutMs }) => timeoutMs !== 0 },
    host: {
      hasApp: async () => true,
      installApp: async () => {},
      terminateApp: async () => {},
      openUrl: (udid, url) => open(udid, metroPortOf(url)),
      launchOnMetro: (udid, _bundleId, port) => open(udid, port),
    },
    holds: async () => false,
  };
}

// The Metro a development client's URL names.
const metroPortOf = (url: string): number =>
  Number(new URL(new URL(url).searchParams.get('url') ?? '').port);

// The apps Peach can open: a standalone build made for Apple's Simulator is not one.
export const metroApps = (apps: CheckoutApps): CheckoutApps => ({
  find: async (checkout) => {
    const app = await apps.find(checkout);

    return app?.build === 'metro' ? app : undefined;
  },
});

export const peachInput = (
  apple: SimulatorsInput,
  cli: Peach,
  pool: PeachPool,
): SimulatorsInput => ({
  host: pool.host,
  companions: pool.companions,
  pool,
  apps: metroApps(apple.apps),
  play: apple.play && peachPlay(cli, pool, apple.play),
  holders: apple.holders,
  sessions: apple.sessions,
  sweepMs: apple.sweepMs,
  retryMs: apple.retryMs,
});
