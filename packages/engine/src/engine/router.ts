import { createAgentsRouter } from '../agents';
import { createAppNavigationRouter } from '../app-navigation';
import { createBlobRouter } from '../blob';
import { createChartPreviewRouter } from '../chart-preview/router';
import { createConversationRouter } from '../conversation';
import { createDevicesRouter } from '../devices';
import { createFeedRouter } from '../feed';
import { createServerLinkPreviewRouter } from '../link-preview';
import { createMcpBrokerRouter } from '../mcp';
import { createMediaRouter } from '../media';
import { createNetworkRouter } from '../network-access';
import { createNotificationsRouter } from '../notifications';
import { createOperationProcedures } from '../operations';
import { createPairingRouter } from '../pairing/router';
import { createPluginsRouter } from '../plugins';
import { mergeRouters, router, routerFactory } from '../rpc';
import { createRunRouter } from '../runs/router';
import { createScreenSightRouter } from '../screen-sight';
import { createShellRouter, Sessions } from '../sessions';
import { createSimulatorRouter } from '../simulators';
import { createSystemRouter } from '../system';
import { attachConversation } from './attach-conversation';
import type { AppRouterDeps } from './router-deps';

// Each router takes only the slice of the Engine's dependencies its type names.
const createAppProcedures = routerFactory((deps: AppRouterDeps) =>
  router({
    blob: createBlobRouter(deps),
    linkPreview: createServerLinkPreviewRouter(deps),
    media: createMediaRouter(deps),
    plugins: createPluginsRouter(deps.plugins),
    agents: createAgentsRouter(deps),
    system: createSystemRouter(deps),
    devices: createDevicesRouter(deps),
    feed: createFeedRouter(deps),
    network: createNetworkRouter(deps),
    pairing: createPairingRouter(deps),
    navigation: createAppNavigationRouter(deps),
    screenSight: createScreenSightRouter(deps),
    chartPreview: createChartPreviewRouter(deps),
  }),
);

// The Plugins' Session acts run through the Session procedures a client calls; a Plugin's archive adds the uncommitted-files refusal.
function attachSessionActs(deps: AppRouterDeps, sessions: Sessions): void {
  deps.plugins.sessionActs.attach({
    archive: async (sessionId, { title }) => {
      await sessions.archiveFromPlugin({ sessionId, pluginTitle: title });
    },
    prompt: (sessionId, text, { pluginId, title }) =>
      sessions.promptFromPlugin(
        { sessionId, prompt: [{ type: 'text', text }] },
        { type: 'plugin', pluginId, title },
      ),
    withdraw: (sessionId, queuedId, { pluginId }) =>
      sessions.withdrawFromPlugin(sessionId, queuedId, pluginId),
  });
}

function autoStartRuns(deps: AppRouterDeps, sessionId: string): void {
  void deps.runs.autoStart(sessionId).catch((error) => {
    const message = error instanceof Error ? error.message : String(error);

    deps.logSessionResult?.(
      `Could not auto-start Runs for Session ${sessionId}: ${message}`,
    );
  });
}

// What core attaches to Sessions once they exist: Runs, Conversations and the badges they feed.
function attachToSessions(deps: AppRouterDeps, sessions: Sessions): void {
  // Runs started before Sessions, so the Feed writer for a pressed command attaches here.
  deps.commandRows.attach(sessions.writeCommandRow);
  attachSessionActs(deps, sessions);
  attachConversation(deps, sessions);
  deps.notifications.observeSessionBadges(sessions.counts);
}

// Operations share the session and shell nouns with the Session procedures that are not Operations.
const createOperationRouters = routerFactory((deps: AppRouterDeps) => {
  const sessions = new Sessions({
    ...deps,
    archiveTerminals: {
      // The Checkout's Simulator lease ends with its Runs (ADR-0074).
      close: async (target): Promise<void> => {
        await Promise.all([
          deps.runs.terminalLifecycle.endArchived(target),
          target.checkout && deps.simulators.leases.release(target.checkout),
        ]);
      },
      removeCheckout: async (checkout, remove): Promise<void> => {
        await deps.simulators.leases.release(checkout);
        await deps.runs.terminalLifecycle.removeCheckout(checkout, remove);
      },
    },
    autoStartRuns: (sessionId): void => autoStartRuns(deps, sessionId),
  });

  if (deps.sessionCommandSignal) {
    const log = deps.logSessionResult ?? ((): void => {});

    sessions.startWatchers(deps.sessionCommandSignal, log);
    sessions.startScheduleMigration(log);
  }

  attachToSessions(deps, sessions);

  const operations = createOperationProcedures({ ...deps, sessions });

  return router({
    ...operations,
    session: mergeRouters(sessions.router, operations.session),
    run: mergeRouters(createRunRouter(deps), operations.run),
    simulator: mergeRouters(createSimulatorRouter(deps), operations.simulator),
    shell: mergeRouters(createShellRouter(deps), operations.shell),
    mcp: mergeRouters(createMcpBrokerRouter(deps), operations.mcp),
    notifications: mergeRouters(
      createNotificationsRouter(deps),
      operations.notifications,
    ),
    conversation: mergeRouters(
      createConversationRouter(deps),
      operations.conversation,
    ),
  });
});

export const createAppRouter = routerFactory((deps: AppRouterDeps) =>
  mergeRouters(createAppProcedures(deps), createOperationRouters(deps)),
);

export type AppRouter = ReturnType<typeof createAppRouter>;
