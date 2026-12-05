import type { PluginProjectInfo } from '@repo/contracts/plugins';
import type { PluginAssetRef } from '@repo/contracts/plugins/assets';
import { replyFailure } from '../access/capability-refusal';
import type { PluginAccess, ActivatedPlugin } from '../access/plugin-access';
import { AccountServices } from '../accounts/account-services';
import type { OpenedAsset } from '../assets/plugin-assets';
import type { SpawnCaller } from '../hooks/spawn-hooks';
import type { PluginReply, PluginValue } from '../protocol/runtime';
import { HeldSecrets } from './held-secrets';
import {
  answerCall,
  failureLine,
  type CallReach,
  type StateRequest,
} from './plugin-calls';
import type { ReplyCounts } from './plugin-fetch-cache';
import { PluginResources, supersede, type Held } from './plugin-resources';
import type { PluginServiceOptions } from './plugin-service-options';
import type { SecretStore } from './secret-store';
import { serviceAccess } from './service-access';
import { projectOf } from './service-project';
import type { PluginStorage } from './storage';

export type { PluginServiceOptions } from './plugin-service-options';

type ServiceRequest = StateRequest &
  Pick<CallReach, 'projectId' | 'query' | 'serverDevice'>;

// The Server boundary for Plugin API calls; each Plugin keeps its own storage and secret store namespace.
export class PluginServices {
  public readonly accountCalls;
  // The secret params of the Operations running now, which the log these services write leaves out.
  public readonly heldSecrets;
  private readonly held = new Map<string, Held>();
  private readonly activated = new Map<string, ActivatedPlugin>();

  constructor(
    readonly storage: PluginStorage,
    private readonly secretStore: SecretStore,
    private readonly options: PluginServiceOptions,
  ) {
    this.accountCalls = new AccountServices(options);
    this.heldSecrets = options.heldSecrets ?? new HeldSecrets();
  }

  onStorageWrite(written: (pluginId: string) => void): void {
    this.storage.onWrite(written);
  }

  projectIds(): Promise<string[]> {
    return this.options.projectIds();
  }

  // When the rate limit that a Plugin's calls since `since` ran into reopens, so a Query that failed on it rests until then.
  limitedUntil(pluginId: string, since: number): number | undefined {
    return this.held.get(pluginId)?.resources.limitedUntil(since);
  }

  // The smallest share of a rate limit the Plugin's calls last had left, if a service said.
  budgetLeft(pluginId: string): number | undefined {
    return this.held.get(pluginId)?.resources.budgetLeft();
  }

  // The replies a Plugin's calls were sent while it runs, paid and free; none before it starts.
  replyCounts(pluginId: string): ReplyCounts | undefined {
    return this.held.get(pluginId)?.resources.replyCounts();
  }

  projectInfo(): Promise<PluginProjectInfo[]> {
    return this.options.projectInfo();
  }

  watchProjects(changed: () => void): () => void {
    return this.options.watchProjects?.(changed) ?? (() => {});
  }

  // A first-party Plugin's declared Capabilities, granted as its worker loads with no prompt (ADR-0030).
  activate(pluginId: string, plugin: ActivatedPlugin): void {
    this.held.get(pluginId)?.resources.release();
    this.held.delete(pluginId);
    this.activated.set(pluginId, plugin);
  }

  public openAsset(reference: PluginAssetRef): Promise<OpenedAsset | null> {
    if (!this.activated.has(reference.pluginId)) return Promise.resolve(null);

    return this.options.assets.open(reference);
  }

  async handle(
    pluginId: string,
    generation: number,
    request: ServiceRequest,
  ): Promise<PluginReply> {
    try {
      const value = await this.attempt({ pluginId, generation }, request);

      return { ok: true, value };
    } catch (error) {
      this.options.log(failureLine(pluginId, request, error));

      return replyFailure(error);
    }
  }

  // Reload, turning off and a crash end the Plugin's child processes, timers and requests, and its Grants.
  release(pluginId: string): void {
    this.accountCalls.release(pluginId);
    this.held.get(pluginId)?.resources.release();
    this.activated.delete(pluginId);
    this.storage.release(pluginId);
  }

  close(): void {
    this.accountCalls.close();

    for (const { resources } of this.held.values()) resources.release();
    this.activated.clear();
    this.storage.close();
  }

  private async attempt(
    caller: SpawnCaller,
    request: ServiceRequest,
  ): Promise<PluginValue> {
    return answerCall(
      {
        ...this.reach(caller),
        projectId: await projectOf(request, () => this.options.projectIds()),
        serverDevice: request.serverDevice,
        query: request.query,
      },
      request,
    );
  }

  private reach({ pluginId, generation }: SpawnCaller): CallReach {
    return {
      pluginId,
      generation,
      resources: this.resources(pluginId, generation),
      ...this.ports(),
      access: this.access(pluginId),
      activated: (): ActivatedPlugin | undefined =>
        this.activated.get(pluginId),
    };
  }

  private ports(): Pick<
    CallReach,
    'storage' | 'secretStore' | 'options' | 'network' | 'accounts' | 'oauth'
  > {
    return {
      storage: this.storage,
      secretStore: this.secretStore,
      options: this.options,
      network: this.options.network ?? {},
      ...this.accountCalls.reach(),
    };
  }

  private access(pluginId: string): () => PluginAccess {
    return () =>
      serviceAccess({
        pluginId,
        plugin: this.activated.get(pluginId),
        storage: this.storage,
        options: this.options,
      });
  }

  // A later worker generation starts with fresh resources; an earlier one's calls are refused.
  private resources(pluginId: string, generation: number): PluginResources {
    const held = this.held.get(pluginId);

    if (held?.generation === generation) return held.resources;
    supersede(held, generation);

    const resources = new PluginResources(this.options.clock);
    this.held.set(pluginId, { generation, resources });

    return resources;
  }
}
