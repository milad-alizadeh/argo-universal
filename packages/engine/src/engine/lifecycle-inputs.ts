import { writeLog } from '@repo/machine-log';
import type { AnyActorRef, InputFrom } from 'xstate';
import {
  createInstalledAgents,
  defaultInstallPorts,
  requireInstalledAgent,
  type InstalledAgents,
} from '../agents';
import { blobsFolderIn } from '../blob';
import {
  ConversationSettingsStore,
  defaultConversationProviders,
  providersOf,
  sessionBriefing,
  type ConversationInput,
} from '../conversation';
import { findMachineActor } from '../lib/machine-actor';
import {
  openSessionsId,
  openSessionsMachine,
  sessionActorId,
  type OpenSessionsInput,
} from '../sessions';
import type { writerMachine } from '../storage';
import type { CloseAcpResourcesInput } from './agent-cleanup';
import type { RecoveryInput } from './engine-recovery';
import { createFeedSources } from './feed-sources';
import { sendEngineMessage } from './ipc';
import { requireRegistry } from './registry-input';
import {
  openDatabaseOf,
  requireDatabaseWriter,
  requireOpenSessions,
  type EngineContext,
} from './setup.machine';

export const recoveryInput = ({
  context,
}: {
  context: Pick<EngineContext, 'database' | 'home'>;
}): RecoveryInput => {
  return {
    database: openDatabaseOf(context),
    home: context.home,
    blobsFolder: blobsFolderIn(context.home),
  };
};

export const writerInput = ({
  context,
}: {
  context: Pick<EngineContext, 'database' | 'now' | 'home'>;
}): InputFrom<typeof writerMachine> => ({
  database: openDatabaseOf(context),
  now: context.now,
  log: (line: string): void =>
    writeLog({ home: context.home, label: 'engine', line }),
  blobsFolder: blobsFolderIn(context.home),
});

type SessionsSource = {
  context: Pick<
    EngineContext,
    | 'database'
    | 'home'
    | 'now'
    | 'createId'
    | 'acpResources'
    | 'installationPorts'
    | 'hookPort'
    | 'baseBranchPort'
    | 'archiveUndoMs'
  >;
};

// Built once for the Engine's life; the HTTP router reads it from the open Sessions.
const installedAgentsInput = ({
  context,
  self,
}: SessionsSource & {
  self: Pick<AnyActorRef, 'system'>;
}): InstalledAgents => {
  const installedAgents = createInstalledAgents({
    database: openDatabaseOf(context),
    home: context.home,
    registry: requireRegistry(self.system),
    resources: context.acpResources,
    ports: context.installationPorts ?? defaultInstallPorts,
  });

  // Usage reads and Turn polls use the Installed Agent's own launch, never a Session's.
  context.acpResources.provideAccountLaunch((id, signal) =>
    installedAgents.accountLaunch(
      requireInstalledAgent(installedAgents, id),
      signal,
    ),
  );

  return installedAgents;
};

export const sessionsInput = ({
  context,
  self,
}: SessionsSource & {
  self: Pick<AnyActorRef, 'system'>;
}): OpenSessionsInput => ({
  database: openDatabaseOf(context),
  runtimeDirectory: context.home,
  now: context.now,
  createId: context.createId,
  acpResources: context.acpResources,
  installedAgents: installedAgentsInput({ context, self }),
  writer: requireDatabaseWriter(self.system),
  ...sessionPolicies(context),
});

const sessionPolicies = (
  context: SessionsSource['context'],
): Pick<OpenSessionsInput, 'hooks' | 'baseBranch' | 'archiveUndoMs'> => ({
  hooks: context.hookPort.hooks,
  baseBranch: context.baseBranchPort.read,
  archiveUndoMs: context.archiveUndoMs,
});

// The Conversation provider the Engine was given, null for none, or the default ones.
const givenOrDefaultProviders = ({
  context,
  self,
}: ConversationInputArgs): ConversationInput['providers'] =>
  context.conversationProvider === undefined
    ? defaultConversationProviders({
        environment: process.env,
        missedPong: (): void =>
          sendEngineMessage({ type: 'missed-voice-pong' }),
        voices: new ConversationSettingsStore(
          openDatabaseOf(context),
          requireDatabaseWriter(self.system),
        ).providerVoices(),
      })
    : providersOf(context.conversationProvider);

const conversationLogOf =
  (home: string) =>
  (line: string): void =>
    writeLog({ home, label: 'conversation', line });

// A Session is open while its actor runs in the Engine's system.
const sessionOpenIn =
  (system: AnyActorRef['system']) =>
  (sessionId: string): boolean =>
    system.get(sessionActorId(sessionId)) !== undefined;

type ConversationInputArgs = {
  context: Pick<
    EngineContext,
    | 'database'
    | 'home'
    | 'now'
    | 'conversationProvider'
    | 'voiceIdleMs'
    | 'voiceReconnectGraceMs'
  >;
  self: Pick<AnyActorRef, 'system'>;
};

export const conversationInput = ({
  context,
  self,
}: ConversationInputArgs): ConversationInput => ({
  providers: givenOrDefaultProviders({ context, self }),
  briefing: sessionBriefing({
    database: openDatabaseOf(context),
    findFeed: (sessionId) =>
      createFeedSources({
        database: openDatabaseOf(context),
        sessions: requireOpenSessions(self.system),
      }).findFeed(sessionId),
    findWriter: () => requireDatabaseWriter(self.system),
  }),
  idleMs: context.voiceIdleMs,
  appReconnectGraceMs: context.voiceReconnectGraceMs,
  log: conversationLogOf(context.home),
  now: context.now,
  sessionOpen: sessionOpenIn(self.system),
});

export { serverInput } from './server-input';

export const cleanupInput = ({
  context,
  self,
}: {
  context: Pick<EngineContext, 'acpResources' | 'mcpServers'>;
  self: Pick<AnyActorRef, 'system'>;
}): CloseAcpResourcesInput => ({
  resources: context.acpResources,
  mcpServers: context.mcpServers,
  sessions: findMachineActor(self.system, openSessionsId, openSessionsMachine),
});
