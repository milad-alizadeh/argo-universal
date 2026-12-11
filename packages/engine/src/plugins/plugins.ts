import type { SessionPullRequestSummary } from '@repo/contracts';
import { writeLog } from '@repo/machine-log';
import {
  watchTurnActivity,
  watchTurnEnds,
  type ReadSessionPullRequests,
} from '../sessions';
import { assemble, type Assembled, type PluginsOptions } from './assemble';
import type { HookPort } from './hooks/hook-port';
import { PluginOperationService } from './operations';
import { LoaderPages } from './pages';
import type { PluginsRouterDeps } from './router';
import type { PluginRuntime } from './runtime/plugin-runtime';
import { SessionActs } from './session-acts';
import type { BaseBranchPort } from './slots/base-branch-port';
import { startBackgroundPlugins } from './start-background';
import {
  discoverPullRequests,
  type ShowGitHubNotice,
} from './turn-end-discovery';

// Engine owns the lifetime. This module owns Plugin assembly and the ordering of its finite operations.
export class Plugins {
  readonly hooks: HookPort['hooks'];
  readonly baseBranch: BaseBranchPort['read'];
  readonly sessionPullRequests: ReadSessionPullRequests;
  readonly router: PluginsRouterDeps;
  private readonly parts: Assembled;
  private readonly unwatchTurns: () => void;
  private readonly unwatchTurnEnds: () => void;
  private readonly home: string;
  private readonly sessionActs = new SessionActs();
  private backgroundStarted?: Promise<void>;

  constructor(options: PluginsOptions) {
    this.home = options.home;
    this.parts = assemble({ ...options, sessionActs: this.sessionActs });
    this.hooks = this.parts.hookPort.hooks;
    this.baseBranch = this.parts.baseBranchPort.read;
    this.sessionPullRequests = (
      contexts,
    ): Promise<Map<string, SessionPullRequestSummary>> =>
      this.parts.service
        .sessionPullRequests(contexts)
        .catch((): Map<string, SessionPullRequestSummary> => new Map());
    this.router = this.routerDeps(options.sessions);
    this.attachHooks();

    this.unwatchTurns = watchTurnActivity(options.sessions, (active) => {
      this.parts.runtime.turnsChanged(active);
    });
    this.unwatchTurnEnds = this.discoverAtTurnEnds(options.sessions);
  }

  readonly openAsset: PluginRuntime['openAsset'] = (reference) =>
    this.parts.runtime.openAsset(reference);

  private discoverAtTurnEnds(sessions: PluginsOptions['sessions']): () => void {
    const discovery = {
      home: this.home,
      operations: this.router.operations,
      unavailable: noticeFor(sessions),
    };

    return watchTurnEnds(sessions, (turn) => {
      void discoverPullRequests(discovery, turn);
    });
  }

  // Called after HTTP binds. Background work cannot delay readiness or start twice.
  listening(): void {
    this.backgroundStarted ??= startBackgroundPlugins(
      this.parts.service,
      this.home,
    );
  }

  async close(): Promise<void> {
    await this.backgroundStarted;
    this.unwatchTurns();
    this.unwatchTurnEnds();
    this.parts.hookPort.detach();
    this.parts.baseBranchPort.detach();
    this.parts.listChanges.close();
    this.router.pages.close();
    await this.parts.runtime.close();
  }

  // What the Plugin procedures reach: the service, its Accounts and the Operations Plugins declare.
  private routerDeps(sessions: PluginsOptions['sessions']): PluginsRouterDeps {
    const { service, drafts, runtime, accounts, listChanges } = this.parts;

    const operations = new PluginOperationService(
      service,
      runtime.operations,
      ({ pluginId, name, caller, params, message }) => {
        if (
          pluginId !== 'github' ||
          name !== 'attach' ||
          !message.includes('Review or extend GitHub access for ')
        )
          return;

        const sessionId =
          typeof params.sessionId === 'string'
            ? params.sessionId
            : caller.sessionId;

        if (sessionId)
          noticeFor(sessions)(sessionId, {
            kind: 'attach-access',
            title: 'Could not attach pull request',
            description: message,
          });
      },
    );

    return {
      plugins: service,
      drafts,
      accounts,
      listChanges,
      operations,
      pages: new LoaderPages(service, runtime, operations),
      sessionActs: this.sessionActs,
    };
  }

  private attachHooks(): void {
    this.parts.hookPort.attach({
      run: (name, event) => this.parts.service.runHooks(name, event),
      log: (line) => writeLog({ home: this.home, label: 'plugins', line }),
    });
    this.parts.baseBranchPort.attach((session) =>
      this.parts.service.baseBranch(session),
    );
  }
}

function noticeFor(sessions: PluginsOptions['sessions']): ShowGitHubNotice {
  return (sessionId, { kind, title, description }): void => {
    const session = sessions.getSnapshot().context.sessions[sessionId];

    session?.getSnapshot().children.feed?.send({
      type: 'feed.change',
      turnId: null,
      blobs: [],
      change: {
        type: 'upsert',
        update: {
          id: `github-discovery-${kind}:${sessionId}`,
          sessionUpdate: 'notice',
          state: 'settled',
          severity: 'warning',
          title,
          description,
        },
      },
    });
  };
}
