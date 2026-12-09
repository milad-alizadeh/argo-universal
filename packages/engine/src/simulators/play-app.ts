import { createHash } from 'node:crypto';
import type { SimulatorStepName } from '@repo/contracts';
import type { BuildOnDevice, PlayPorts, PlayTarget } from './play-ports';
import type { DeviceConnection, SimulatorsInput } from './simulator-ports';
import { type OpeningProgress, StartFailure } from './simulator-start';

// Which platform and profile this build is for, so a cached build never fits another.
const platform = 'ios';

const profile = 'debug';

type Devices = Pick<SimulatorsInput, 'host' | 'companions'>;

// What Play uses: the build toolchain and the device's host and companions.
export interface Toolbox {
  ports: PlayPorts;
  devices: Devices;
}

export interface PlayStart {
  device: string;
  target: PlayTarget;
  checkout: { projectId: string; checkoutPath: string };
  // Builds even when the installed or cached build fits.
  rebuild: boolean;
  servingPort?: number;
  // Ends the native build when the viewer moves on or the Server closes.
  signal: AbortSignal;
}

type PlayPlan = SimulatorStepName[];

const withBuild: PlayPlan = ['boot', 'build', 'metro', 'javascript'];

const withoutBuild: PlayPlan = ['boot', 'metro', 'javascript'];

const commandHashLength = 12;

// The build command is part of what made the build, so a different one never reuses it.
const commandHash = (command: string | undefined): string =>
  createHash('sha256')
    .update(command ?? '')
    .digest('hex')
    .slice(0, commandHashLength);

// A build is reusable only under the hash of the native inputs, for this platform and profile, app, toolchain and build command.
const keyOf = (
  hash: string | undefined,
  toolchain: string,
  { bundleId, kind, buildCommand }: PlayTarget,
): string | undefined =>
  hash === undefined
    ? undefined
    : `${hash}|${platform}|${profile}|${toolchain}|${bundleId}|${kind}|${commandHash(buildCommand)}`;

// The last lines of a Run's output say why it stopped; the Terminal has the rest.
const reasonFrom = (name: string, tail: string): string => {
  const last = tail
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-2)
    .join(' ');

  return last === '' ? `${name} did not become ready.` : last;
};

// The URL a development client opens to load JavaScript from this Metro, and only this one.
const developmentClientUrl = (scheme: string, port: number): string => {
  const metro = encodeURIComponent(`http://localhost:${port}`);

  return `${scheme}://expo-development-client/?url=${metro}&disableOnboarding=1`;
};

interface Fit {
  // The build key; undefined when the native inputs cannot be hashed.
  key: string | undefined;
  action: 'reuse' | 'install' | 'build';
  cachedPath?: string;
}

/*
 * One Play of one app on one device: boots it, makes sure it holds a development build that fits the app's native inputs,
 * starts or reuses this Checkout's Metro and opens the app on that Metro's own port, proving the app connected to it. A build
 * that fits is reused, so a JavaScript-only edit never builds; a native change, an unknown fingerprint or a rebuild builds.
 */
class AppPlay {
  private readonly ports: PlayPorts;
  private readonly devices: Devices;

  public constructor(
    { ports, devices }: Toolbox,
    private readonly start: PlayStart,
    private readonly began: OpeningProgress['began'],
  ) {
    this.ports = ports;
    this.devices = devices;
  }

  public async run({ connection, linked }: OpeningProgress): Promise<void> {
    const hashing = this.ports.toolchain
      .fingerprint(this.start.target.root)
      .catch(() => void 0);

    const link = connection ?? (await this.boot());

    if (!connection) linked(link);

    const hash = await hashing;

    if (!this.start.signal.aborted) await this.open(hash, link.openPrompt);
  }

  private get on(): BuildOnDevice {
    return {
      udid: this.start.device,
      bundleId: this.start.target.bundleId,
    };
  }

  private async step<Done>(
    step: SimulatorStepName,
    plan: PlayPlan,
    work: () => Promise<Done>,
  ): Promise<Done> {
    this.began(step, plan);

    try {
      return await work();
    } catch (error) {
      throw new StartFailure(step, error);
    }
  }

  // Work outside a named step still ends the start as a failure at the step it belongs to, never leaving it "starting".
  private async checked<Done>(
    step: SimulatorStepName,
    work: () => Promise<Done>,
  ): Promise<Done> {
    try {
      return await work();
    } catch (error) {
      throw new StartFailure(step, error);
    }
  }

  private boot(): Promise<DeviceConnection> {
    return this.step('boot', withBuild, async () => {
      await this.devices.host.boot(this.start.device);

      return this.devices.companions.connect(this.start.device);
    });
  }

  private async open(
    hash: string | undefined,
    openPrompt: DeviceConnection['openPrompt'],
  ): Promise<void> {
    const fit = await this.checked('boot', () => this.fit(hash));

    if (fit.action === 'install')
      await this.checked('build', () => this.install(fit));

    if (fit.action === 'build')
      await this.step('build', withBuild, () => this.build());

    const plan = fit.action === 'build' ? withBuild : withoutBuild;
    const port = await this.step('metro', plan, () => this.metro());

    await this.step('javascript', plan, () =>
      this.openOnMetro(port, openPrompt),
    );
  }

  // Whether the device's build, or a kept one, fits the native inputs. Unknown compatibility means build.
  private async fit(hash: string | undefined): Promise<Fit> {
    const key = keyOf(
      hash,
      await this.ports.toolchain.environment(),
      this.start.target,
    );

    if (key === undefined || this.start.rebuild)
      return { key, action: 'build' };

    const { udid, bundleId } = this.on;
    const { store, host } = this.ports;

    if (
      (await store.installed(this.on)) === key &&
      (await host.hasApp(udid, bundleId))
    )
      return { key, action: 'reuse' };

    const cachedPath = await store.cached(key);

    return cachedPath === undefined
      ? { key, action: 'build' }
      : { key, action: 'install', cachedPath };
  }

  private async install({ key, cachedPath }: Fit): Promise<void> {
    if (cachedPath === undefined || key === undefined) return;

    await this.ports.host.installApp(this.start.device, cachedPath);
    await this.ports.store.markInstalled(this.on, key);
  }

  private async build(): Promise<void> {
    const { root, buildCommand, bundleId, kind } = this.start.target;

    if (buildCommand && this.start.target.run.saved)
      await this.ports.runs.checkCurrent(
        this.start.checkout,
        this.start.target.run.name,
      );

    await this.ports.toolchain.build({
      kind,
      root,
      udid: this.start.device,
      bundleId,
      command: buildCommand,
      env: this.start.target.run.draft.env,
      signal: this.start.signal,
    });

    /*
     * `react-native run-ios` launches the app on the default Metro port while it installs, which may be another Checkout's Metro.
     * Ending it now keeps it from staying attached there; it is started again on this Checkout's Metro.
     */
    if (kind === 'react-native' || kind === 'flutter')
      await this.ports.host.terminateApp(this.start.device, bundleId);

    // Prebuild and the pod install change the native project, so the build is keyed by the inputs it ended with.
    const key = keyOf(
      await this.ports.toolchain.fingerprint(root).catch(() => void 0),
      await this.ports.toolchain.environment(),
      this.start.target,
    );

    if (key !== undefined) await this.ports.store.keep(key, this.on);

    // A build that cannot be keyed fits nothing later, so the device is marked as holding an unknown one.
    await this.ports.store.markInstalled(this.on, key ?? 'unknown');
  }

  // Starts the Checkout's Metro Run, or finds it running, and gives the port it listens on.
  private async metro(): Promise<number> {
    const { checkout, target } = this.start;

    const port =
      this.start.servingPort ??
      (await this.ports.runs.existing(checkout, target));

    if (port !== undefined) return port;

    this.start.signal.throwIfAborted();

    if (!target.run.saved) await this.ports.saver.save(checkout, target);

    const result = await this.ports.runs.start(checkout, target.run.name);

    if (!result.ready)
      throw new Error(reasonFrom(target.run.name, result.tail));

    return result.port;
  }

  // Starts the app so it loads from this Metro: an Expo client from its URL, a bare app by being told the address at launch.
  private async openFresh(port: number): Promise<void> {
    const { target, device } = this.start;
    const { host } = this.ports;

    if (target.scheme === undefined)
      return host.launchOnMetro(device, target.bundleId, port);

    await host.openUrl(device, developmentClientUrl(target.scheme, port));
  }

  private async openOnMetro(
    port: number,
    openPrompt: DeviceConnection['openPrompt'],
  ): Promise<void> {
    const { target } = this.start;
    const { device } = this.start;
    const { host, metro } = this.ports;

    const deviceName = (await this.devices.host.list()).find(
      ({ udid }) => udid === device,
    )?.name;

    const app = {
      port,
      bundleId: target.bundleId,
      deviceName,
      signal: this.start.signal,
    };

    // An app already connected to this Metro follows its edits by Fast Refresh, so it only comes to the front.
    if (
      await metro.connected({ ...app, timeoutMs: 0, reportUnavailable: true })
    )
      return this.devices.host.launchApp(device, target.bundleId);

    // An app left running on another Metro keeps the JavaScript it loaded, so it starts again to load this one's.
    await host.terminateApp(device, target.bundleId);
    await this.openFresh(port);

    if (
      !(await metro.connected({
        ...app,
        openPrompt: target.scheme ? openPrompt : undefined,
      }))
    )
      throw new Error(
        `${target.label} did not connect to Metro on port ${port}. Open the Run's Terminal to see why.`,
      );
  }
}

export const playApp = (
  toolbox: Toolbox,
  start: PlayStart,
  progress: OpeningProgress,
): Promise<void> => new AppPlay(toolbox, start, progress.began).run(progress);
