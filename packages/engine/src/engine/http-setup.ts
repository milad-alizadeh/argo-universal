import { writeLog } from '@repo/machine-log';
import { AppNavigation } from '../app-navigation';
import { blobsFolderIn } from '../blob';
import { ensureServerIdentity } from '../devices';
import { DeviceAdmission } from '../devices/admit-device';
import { OpenChannels } from '../devices/open-channels';
import { listeningAddresses, LocalNetworkAccess } from '../network-access';
import { Notifications } from '../notifications';
import { ensureControlToken } from '../operations';
import { PairingRegistrations } from '../pairing/registrations';
import { PairingTickets } from '../pairing/tickets';
import { Plugins } from '../plugins';
import { CommandRowPort, createRuns, launchTerminal } from '../runs';
import { ArchivedCheckoutSweep } from '../sessions';
import {
  createSimulators,
  openCheckoutSessions,
  sessionHolderNames,
} from '../simulators';
import { readServerId } from '../system';
import { discoveryNameOf } from './announce-server';
import { httpRouterInput } from './http-router-input';
import type { HttpServerOptions, HttpSetup, RoutedSetup } from './http-server';
import { createAppRouter } from './router';
import { createAppRouterDeps } from './router-deps';

// Everything the Server holds for its whole life: its storage, its Plugins, its identity and the Pairing Tickets it has outstanding.
export async function prepareHttpServer(
  options: HttpServerOptions,
  port: () => number,
): Promise<RoutedSetup> {
  const controlToken = await ensureControlToken(options.home);
  const identity = await ensureServerIdentity(options);
  const setup = await prepareHttpSetup(options, identity.publicKey);
  const pairing = preparePairing(options);

  return routed({ options, setup, controlToken, pairing, port }, identity);
}

type ServerIdentity = Awaited<ReturnType<typeof ensureServerIdentity>>;

// What the Server's own identity adds to the setup: the key the handshake runs on, and the router built over both.
const routed = (
  sources: Omit<RouterSources, 'publicKey'>,
  { keypair, publicKey }: ServerIdentity,
): RoutedSetup => ({
  ...sources.setup,
  ...sources.pairing,
  controlToken: sources.controlToken,
  serverPublicKey: publicKey,
  staticKey: keypair,
  appRouter: routerFor({ ...sources, publicKey }),
});

interface RouterSources {
  readonly options: HttpServerOptions;
  readonly setup: HttpSetup;
  readonly controlToken: string;
  readonly publicKey: string;
  readonly pairing: Pairing;
  // The port the Server bound, read once it listens.
  readonly port: () => number;
}

const routerFor = (sources: RouterSources): RoutedSetup['appRouter'] =>
  createAppRouter(createAppRouterDeps(routerInput(sources)));

// What the Server's own identity adds to the router's dependencies: its static public key, the name it is announced by, and the Pairing Tickets and registrations it shares with the channel.
const routerInput = ({
  options,
  setup,
  controlToken,
  publicKey,
  pairing,
  port,
}: RouterSources): Parameters<typeof createAppRouterDeps>[0] => ({
  ...httpRouterInput(options, setup, controlToken),
  ...pairingInput(options, pairing, port),
  serverPublicKey: publicKey,
});

const pairingInput = (
  options: HttpServerOptions,
  pairing: Pairing,
  port: () => number,
): Pick<
  Parameters<typeof createAppRouterDeps>[0],
  'discoveryName' | 'addresses' | 'tickets' | 'registrations' | 'channels'
> => ({
  discoveryName: discoveryNameOf(options),
  addresses: (): string[] => listeningAddresses(port()),
  tickets: pairing.tickets,
  registrations: pairing.registrations,
  channels: pairing.channels,
});

type Pairing = Pick<
  RoutedSetup,
  'tickets' | 'registrations' | 'admission' | 'channels'
>;

/*
 * The one set of Pairing Tickets a Server has outstanding, and the one place a registration is reported to.
 * The pair sheet mints through the router and a connecting Device spends through the channel, so both sides must hold the same ones.
 */
function preparePairing(options: HttpServerOptions): Pairing {
  const now = options.now ?? Date.now;
  const tickets = new PairingTickets(now);
  const registrations = new PairingRegistrations();

  return {
    tickets,
    registrations,
    channels: new OpenChannels(),
    admission: admitting(options, { tickets, registrations }, now),
  };
}

const admitting = (
  options: HttpServerOptions,
  pairing: Pick<Pairing, 'tickets' | 'registrations'>,
  now: () => number,
): DeviceAdmission =>
  new DeviceAdmission({
    database: options.database,
    databaseWriter: options.databaseWriter,
    createId: options.createId,
    tickets: pairing.tickets,
    registrations: pairing.registrations,
    now,
  });

async function prepareHttpSetup(
  options: HttpServerOptions,
  serverPublicKey: string,
): Promise<HttpSetup> {
  const serverId = await readServerId(options.database, options.databaseWriter);

  const commandRows = new CommandRowPort();

  const runs = createRuns({
    database: options.database,
    writer: options.databaseWriter,
    home: options.home,
    spawn: options.terminalSpawner ?? launchTerminal,
    now: options.now ?? Date.now,
    createId: options.createId,
    // Stopping the app's Run ends the Checkout's Simulator lease (ADR-0074).
    stopped: (checkout, name) =>
      void simulators.leases.runStopped(checkout, name),
    writeCommandRow: commandRows.write,
  });

  const simulators = createSimulators(runs, options.home, {
    holders: sessionHolderNames(options.database),
    sessions: openCheckoutSessions(options.database),
    ...options.simulatorPorts,
  });

  return {
    database: options.database,
    blobsFolder: blobsFolderIn(options.home),
    commandAdmission: options.commandAdmission ?? new AbortController(),
    notifications: new Notifications({
      ...options,
      serverId,
      serverPublicKey,
      logNotification: (line): void =>
        writeLog({ home: options.home, label: 'notifications', line }),
    }),
    plugins: new Plugins(options),
    appNavigation: new AppNavigation({ serverId }),
    localNetworkAccess: networkAccessOf(options),
    runs,
    commandRows,
    simulators,
    checkoutSweep: new ArchivedCheckoutSweep({
      database: options.database,
      writer: options.databaseWriter,
      recover: options.recoverCheckouts,
    }),
  };
}

const networkAccessOf = (options: HttpServerOptions): LocalNetworkAccess =>
  new LocalNetworkAccess(options.database, options.databaseWriter);
