import type { SessionPullRequestSummary } from '@repo/contracts';
import type { PluginInstruction } from '@repo/contracts/operations/control';
import type {
  HookEventName,
  PluginList,
  PluginSettings as PluginSettingsOutput,
  PluginSettingValue,
} from '@repo/contracts/plugins';
import {
  type DeclaredItems,
  type DeclaredItemsInput,
} from '@repo/contracts/plugins/declared-slots';
import {
  currentDraftState,
  draftPageAt,
  draftStateKey,
} from '@repo/contracts/plugins/drafts';
import type { Json, JsonObject } from '@repo/contracts/plugins/hook-protocol';
import type { PageAddress } from '@repo/contracts/plugins/page-address';
import {
  hooksEvent,
  rendersSlot,
} from '@repo/contracts/plugins/plugin-contributions';
import {
  ReplaceableInput,
  type ReplaceableAnswer,
  type RenderFailureInput,
} from '@repo/contracts/plugins/replaceable';
import type {
  PluginFailure,
  PluginBadge,
  PluginStatus,
} from '@repo/contracts/plugins/runtime';
import {
  type SlotItems,
  type SlotItemsInput,
} from '@repo/contracts/plugins/wire';
import type { RpcConnection } from '../rpc';
import type { BaseBranchSession, SessionPullRequestContext } from '../sessions';
import { discoverPlugins } from './discovery/loader';
import { startsWithServer } from './discovery/plugin-contributions';
import { callerOf } from './hooks/hook-rules';
import { LocatedCache } from './located-cache';
import {
  applyDev,
  applyEnabled,
  applyStatus,
  locatePlugin,
  pluginLocation,
  startPlugins,
  type PluginServiceDeps,
} from './located-plugins';
import { pluginInstructions } from './plugin-instructions';
import { startOrderedPlugins } from './plugin-order';
import { readBaseBranch } from './slots/base-branch';
import { declaredItems } from './slots/declared-items';
import { renderSlot } from './slots/render-slot';
import { readSessionPullRequests } from './slots/session-pull-requests';
import { slotItemsFor } from './slots/slot-streams';

export type { PluginServiceDeps } from './located-plugins';

export class PluginService {
  private readonly deps: PluginServiceDeps;

  // Where Plugins are found is read from disk once and kept; a Server shares its cache with the runtime's dev builds.
  constructor(deps: PluginServiceDeps) {
    this.deps = { ...deps, located: deps.located ?? new LocatedCache() };
  }

  async startBackground(): Promise<void> {
    await Promise.all([this.list(), this.deps.pluginRuntime.refreshProjects()]);
    await startPlugins(this.deps, ({ plugin }) => startsWithServer(plugin));
  }

  async list(): Promise<PluginList> {
    const result = await discoverPlugins(this.deps);

    applyEnabled(result, this.deps.pluginSettings);
    applyStatus(result, this.deps.pluginRuntime);
    applyDev(result, this.deps.dev);

    return result;
  }

  // Each enabled Plugin's instructions, read from its folder without running its code, in Plugin id order.
  async instructions(): Promise<PluginInstruction[]> {
    return pluginInstructions(this.deps);
  }

  async declared(input: DeclaredItemsInput): Promise<DeclaredItems> {
    return declaredItems(await this.list(), input);
  }

  // A state the manifest does not declare has no Loader answer. The Draft explains it in the page.
  async missingDraftState({
    pluginId,
    path,
    pageState,
  }: PageAddress): Promise<string | null> {
    if (!this.deps.dev || typeof pageState[draftStateKey] !== 'string')
      return null;

    const { plugin } = await locatePlugin(this.deps, pluginId);
    const page = draftPageAt(plugin.manifest.contributes.drafts, path);

    if (!page) return null;

    const state = currentDraftState(page.states, pageState);

    return page.states.includes(state)
      ? null
      : `Draft state ${state} is not declared.`;
  }

  async activate(pluginId: string): Promise<PluginStatus> {
    return this.deps.pluginRuntime.activate(
      await pluginLocation(this.deps, pluginId),
    );
  }

  // Turning a Plugin off stops its worker and releases what it holds; it starts again when next asked for.
  async setEnabled(pluginId: string, enabled: boolean): Promise<void> {
    await locatePlugin(this.deps, pluginId);
    await this.deps.pluginSettings.setEnabled(pluginId, enabled);
    this.deps.located?.clear();
    // An open list's refresh clock follows the setting: off releases it, on sets it again.
    this.deps.pluginRuntime.items.refresh.restarted(pluginId);

    if (!enabled) return this.deps.pluginRuntime.deactivate(pluginId);

    // The toggle is answered once the setting is durable; `list` reports a Plugin that then fails to start.
    void this.startBackground().catch(() => null);
  }

  settings(pluginId: string): Promise<PluginSettingsOutput> {
    return this.deps.pluginSettings.values(pluginId);
  }

  async setSetting(change: {
    pluginId: string;
    key: string;
    value: PluginSettingValue;
  }): Promise<void> {
    await this.deps.pluginSettings.change(change);
    // A page that draws from a Setting, such as a sign-in waiting for its OAuth app, draws again with the new value.
    this.deps.pluginRuntime.changes.settingChanged(change.pluginId);
  }

  // Starts each Plugin that hooks the event, in load order, then runs their Hooks over core (ADR-0027).
  async runHooks(name: HookEventName, event: JsonObject): Promise<Json> {
    const { hooks } = this.deps.pluginRuntime;
    const exempt = hooks.exempt(callerOf(name, event));

    const started = await startPlugins(
      this.deps,
      ({ plugin }) =>
        hooksEvent(plugin, name) && !exempt.has(plugin.manifest.id),
    );

    return hooks.run({ ...started, exempt }, name, event);
  }

  // The branch a Plugin names for the Session's work to merge into; its Changes are compared against it (ADR-0052).
  baseBranch(session: BaseBranchSession): Promise<string | null> {
    return readBaseBranch(this.deps, session);
  }

  // Primary pull request summary per Session from Plugins filling the Changes Slot (ADR-0052).
  public sessionPullRequests(
    contexts: readonly SessionPullRequestContext[],
  ): Promise<Map<string, SessionPullRequestSummary>> {
    return readSessionPullRequests(this.deps, contexts);
  }

  slotItems(
    input: SlotItemsInput,
    connection: RpcConnection,
  ): AsyncGenerator<SlotItems> {
    return slotItemsFor(this.deps, input, connection);
  }

  public async render(
    input: ReplaceableInput,
    connection: RpcConnection,
  ): Promise<ReplaceableAnswer> {
    const plugins = await startOrderedPlugins(this.deps, ({ plugin }) =>
      rendersSlot(plugin, input.slotId),
    );

    return renderSlot(this.deps.pluginRuntime, { input, plugins }, connection);
  }

  /*
   * An App's report that it could not draw a replacement, logged once per Plugin and Slot. A paired App is
   * not trusted to name a Plugin: one the Server does not have is refused, so it cannot forge or grow the log.
   */
  public async renderFailed(input: RenderFailureInput): Promise<void> {
    await locatePlugin(this.deps, input.pluginId);
    this.deps.pluginRuntime.drawingFailed(input);
  }

  public failures(signal: AbortSignal): AsyncGenerator<PluginFailure[]> {
    return this.deps.pluginRuntime.watchFailures(signal);
  }

  public badges(signal: AbortSignal): AsyncGenerator<PluginBadge[]> {
    return this.deps.pluginRuntime.data.badges.watch(signal);
  }
}
