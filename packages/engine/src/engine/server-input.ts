import type { Database } from '@repo/db';
import type { AnyActorRef } from 'xstate';
import { ConversationSettingsStore } from '../conversation';
import { requireConversations } from './conversation-input';
import type { HttpServerOptions } from './http-server';
import { requireRegistry } from './registry-input';
import {
  openDatabaseOf,
  requireDatabaseWriter,
  requireOpenSessions,
  type EngineContext,
} from './setup.machine';

type ServerSource = {
  context: Pick<
    EngineContext,
    | 'now'
    | 'sessionTokens'
    | 'mcpServers'
    | 'createId'
    | 'commandAdmission'
    | 'acp'
    | 'notificationOptions'
    | 'home'
    | 'userHome'
    | 'port'
    | 'firstPartyPluginsDirectory'
    | 'secretStore'
    | 'pluginNetwork'
    | 'pluginOAuth'
    | 'pluginClock'
    | 'watchPlugins'
    | 'acceptLinkedDevPlugins'
    | 'version'
    | 'startedAt'
    | 'database'
    | 'hookPort'
    | 'baseBranchPort'
    | 'operationWaitClock'
    | 'slashCommandsWaitMs'
    | 'discoveryName'
    | 'terminalSpawner'
    | 'simulatorPorts'
    | 'recoverCheckouts'
  >;
  self: Pick<AnyActorRef, 'system'>;
};

type ServerInput = (source: ServerSource) => HttpServerOptions;

const conversationSettings = (
  system: AnyActorRef['system'],
  database: Database,
): ConversationSettingsStore =>
  new ConversationSettingsStore(database, requireDatabaseWriter(system));

const conversationActor = (
  system: AnyActorRef['system'],
  database: Database,
): ReturnType<typeof requireConversations> =>
  requireConversations(system, conversationSettings(system, database));

// The actors the Server reaches the Engine through.
const engineActors = (
  system: AnyActorRef['system'],
  database: Database,
): Pick<
  HttpServerOptions,
  'sessions' | 'conversation' | 'databaseWriter' | 'registry'
> => ({
  sessions: requireOpenSessions(system),
  conversation: conversationActor(system, database),
  databaseWriter: requireDatabaseWriter(system),
  registry: requireRegistry(system),
});

export const serverInput: ServerInput = ({ context, self }) => ({
  createId: context.createId,
  sessionTokens: context.sessionTokens,
  mcpServers: context.mcpServers,
  ...engineActors(self.system, openDatabaseOf(context)),
  commandAdmission: context.commandAdmission,
  acp: context.acp,
  userHome: context.userHome,
  hookPort: context.hookPort,
  baseBranchPort: context.baseBranchPort,
  operationWaitClock: context.operationWaitClock,
  slashCommandsWaitMs: context.slashCommandsWaitMs,
  terminalSpawner: context.terminalSpawner,
  simulatorPorts: context.simulatorPorts,
  recoverCheckouts: context.recoverCheckouts,
  ...serverConfiguration(context),
  database: openDatabaseOf(context),
});

type ServerConfiguration = Pick<
  HttpServerOptions,
  | 'home'
  | 'port'
  | 'now'
  | 'version'
  | 'startedAt'
  | 'notificationOptions'
  | 'firstPartyPluginsDirectory'
  | 'secretStore'
  | 'pluginNetwork'
  | 'pluginOAuth'
  | 'pluginClock'
  | 'watchPlugins'
  | 'acceptLinkedDevPlugins'
  | 'discoveryName'
>;

function serverConfiguration(
  context: ServerConfiguration,
): ServerConfiguration {
  return {
    ...whereAndWhat(context),
    notificationOptions: context.notificationOptions,
    discoveryName: context.discoveryName,
    firstPartyPluginsDirectory: context.firstPartyPluginsDirectory,
    secretStore: context.secretStore,
    pluginNetwork: context.pluginNetwork,
    ...pluginFlowOptions(context),
  };
}

function whereAndWhat(
  context: ServerConfiguration,
): Pick<
  ServerConfiguration,
  'home' | 'port' | 'version' | 'startedAt' | 'now'
> {
  return {
    now: context.now,
    home: context.home,
    port: context.port,
    version: context.version,
    startedAt: context.startedAt,
  };
}

function pluginFlowOptions(
  context: ServerConfiguration,
): Pick<
  ServerConfiguration,
  'pluginOAuth' | 'pluginClock' | 'watchPlugins' | 'acceptLinkedDevPlugins'
> {
  return {
    pluginOAuth: context.pluginOAuth,
    pluginClock: context.pluginClock,
    watchPlugins: context.watchPlugins,
    acceptLinkedDevPlugins: context.acceptLinkedDevPlugins,
  };
}
