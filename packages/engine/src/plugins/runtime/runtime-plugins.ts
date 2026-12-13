import type { PluginHooks } from '../hooks/plugin-hooks';
import type { HostConnection } from '../host/connection';
import {
  notStarted,
  type PluginStatus,
  type HostMessage,
} from '../protocol/runtime';
import { RuntimePlugin } from './plugin';
import {
  activatedPlugin,
  hookAllowance,
  type PluginLocation,
} from './plugin-location';
import type { RuntimeResources } from './runtime-resources';
import type { PluginBuilds } from './runtime-setup';
import { hostCrashLine } from './status';

type PluginInput = ConstructorParameters<typeof RuntimePlugin>[0];

type Dependencies = {
  host: HostConnection;
  hooks: PluginHooks;
  clockStart: () => number | undefined;
  resources: RuntimeResources;
  log: (line: string) => void;
  builds: PluginBuilds;
};

export class RuntimePlugins {
  private readonly plugins = new Map<string, RuntimePlugin>();
  private closed = false;
  private turnsRunning = false;

  constructor(private readonly input: Dependencies) {}

  // A dev build that lands while a Turn runs waits for Turns to end (ADR-0027).
  turnsChanged(active: boolean): void {
    this.turnsRunning = active;

    if (active) return;

    for (const plugin of this.plugins.values()) plugin.flushReload();
  }

  showDraft(pluginId: string): Promise<string | null> {
    const plugin = this.plugins.get(pluginId);

    return plugin
      ? plugin.showDraft()
      : Promise.resolve('Plugin is not running');
  }

  runningIds(): string[] {
    return this.plugins
      .entries()
      .filter(([, plugin]) => plugin.status.state === 'running')
      .map(([id]) => id)
      .toArray();
  }

  status(pluginId: string): PluginStatus {
    return this.plugins.get(pluginId)?.status ?? notStarted;
  }

  activate(location: PluginLocation): Promise<PluginStatus> {
    if (this.closed) throw new Error('Plugin runtime is closed');
    const { pluginId } = location.entry;
    const plugin = this.pluginFor(location);
    this.input.hooks.allow(pluginId, hookAllowance(location));
    const activated = plugin.activate(activatedPlugin(location));
    this.configureBackground(location);

    return activated;
  }

  private pluginFor(location: PluginLocation): RuntimePlugin {
    const existing = this.plugins.get(location.entry.pluginId);

    if (existing) return existing;
    const plugin = new RuntimePlugin(this.pluginInput(location));
    this.plugins.set(location.entry.pluginId, plugin);

    return plugin;
  }

  private configureBackground(location: PluginLocation): void {
    const { background, watching } = this.input.resources.passes;

    if (location.background)
      background.configure(location.entry.pluginId, location.background, () =>
        this.requireRunning(location),
      );

    if (location.watch)
      watching.configure(location.entry.pluginId, location.watch, () =>
        this.requireRunning(location),
      );
  }

  // The pass owns the retry: its interval is the backoff, so a crash is not final.
  private async requireRunning(location: PluginLocation): Promise<void> {
    this.plugins.get(location.entry.pluginId)?.restartAfterCrash();

    requireStarted(await this.activate(location));
  }

  private pluginInput(location: PluginLocation): PluginInput {
    const { host, clockStart, resources, log, builds } = this.input;

    return {
      entry: location.entry,
      host,
      log,
      watch: builds.watch,
      rebuilt: (initial) => builds.rebuilt(location.entry.pluginId, initial),
      clockStart,
      deferReload: () => this.turnsRunning,
      grant: (plugin, generation) =>
        resources.activate(location, plugin, generation),
      release: () => this.release(location.entry.pluginId),
      changed: (status) => resources.changed(location, status),
    };
  }

  private release(pluginId: string): void {
    this.input.resources.release(pluginId);
    this.input.hooks.release(pluginId);
  }

  async deactivate(pluginId: string): Promise<void> {
    this.input.resources.passes.background.remove(pluginId);
    this.input.resources.passes.watching.remove(pluginId);
    this.input.resources.failures.ended(pluginId);
    const plugin = this.plugins.get(pluginId);

    if (plugin) {
      this.plugins.delete(pluginId);
      await plugin.stop();
    }

    // Turned off or removed, not restarting: its last good items no longer stand in for it.
    this.input.resources.items.forget(pluginId);
  }

  update({
    pluginId,
    generation,
    state,
    hanging,
    error,
  }: Extract<HostMessage, { type: 'status' }>): void {
    if (state === 'running') this.input.resources.running(pluginId, generation);

    this.plugins.get(pluginId)?.update({ state, hanging, error }, generation);
  }

  crashed(message: string): void {
    this.input.log(hostCrashLine(message, this.plugins));

    for (const plugin of this.plugins.values()) plugin.hostCrashed(message);
  }

  async close(): Promise<void> {
    this.closed = true;
    await Promise.all(
      [...this.plugins.values()].map((plugin) => plugin.close()),
    );
  }
}

function requireStarted(status: PluginStatus): void {
  if (status.state !== 'running')
    throw new Error(status.error ?? 'Plugin did not start');
}
