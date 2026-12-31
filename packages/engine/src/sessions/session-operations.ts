import type {
  SessionSetConfigOptionInput,
  SessionSetConfigOptionOutput,
} from '@repo/contracts';
import type {
  operations,
  readerOperations,
  sessionOperations,
} from '@repo/contracts/operations';
import type { z } from 'zod';
import { createAgentMessageReader } from '../feed';
import { archiveSession, unarchiveSession } from './archive/archive-commands';
import { readSessionChanges, readSessionDiff } from './change-readers';
import { applySessionConfig, listSlashCommands } from './configuration';
import type { SessionList } from './list/session-list';
import { namedParam } from './named-param';
import type { OpenSessions } from './open-sessions';
import { closeFollowThrough } from './orchestration/result-store';
import { managePromptQueue, submitAppPrompt } from './queue-commands';
import { createSessionAgentReader, listSessionBranches } from './readers';
import { restartSession } from './restart/restart-session';
import type { Schedules } from './schedules';
import { cancelSession } from './session-closure';
import { declareSubagentRole } from './session-declare-subagent-role';
import { handoffSession } from './session-handoff';
import { createPlugin } from './session-new-plugin';
import { renameSession } from './session-rename';
import { saveSessionPlan } from './session-save-plan';
import type { SessionHandlerSources } from './session-sources';
import { listSessionShells } from './shells/list';
import { stopShell } from './shells/stop';
import { createSessionSnapshotReader } from './snapshot';
import { setSessionTodoStep, setSessionTodos } from './todos';

// The Session Operations that answer with their result; a new Session and a Prompt start native work instead.
type SessionOperationId = Exclude<
  keyof typeof sessionOperations | keyof typeof readerOperations | 'plugin.new',
  'session.new' | 'session.prompt'
>;

export type SessionOperationImplementations = {
  [Id in SessionOperationId]: (
    params: z.output<(typeof operations)[Id]['params']>,
    connectionSignal?: AbortSignal,
  ) => Promise<z.output<(typeof operations)[Id]['result']>>;
};

type ScheduleId =
  | 'session.schedulePrompt'
  | 'session.listSchedules'
  | 'session.editSchedule'
  | 'session.manageSchedule';

type ActId = Exclude<SessionOperationId, keyof typeof readerOperations>;

type ReadId = Exclude<SessionOperationId, ActId>;

// The reads built once, over the Feed and the live Session.
type FeedReadId = 'session.feed' | 'session.get' | 'session.listAgents';

export const sessionOperationImplementations = (
  sources: SessionHandlerSources,
  list: SessionList,
  schedules: Schedules,
): SessionOperationImplementations => ({
  'session.schedulePrompt': (input) => schedules.create(input),
  'session.manageSchedule': (input) => schedules.manage(input),
  'session.editSchedule': (input) =>
    schedules.manage({ ...input, action: 'edit' }),
  'session.listSchedules': async ({ sessionId }) => schedules.list(sessionId),
  ...actImplementations(sources),
  ...feedReads(sources),
  ...rowReads(sources, list),
});

const actImplementations = (
  sources: SessionHandlerSources,
): Pick<SessionOperationImplementations, Exclude<ActId, ScheduleId>> => ({
  ...queueImplementations(sources),
  'session.handoff': (input) => handoffSession(sources, input),
  'session.closeFollowThrough': async ({ sessionId }) => {
    sources.open.admit();

    const starterId = namedParam(
      sessionId,
      'Pass the Session whose follow-through should close.',
    );

    sources.readSession(starterId);
    await sources.open.write(closeFollowThrough(starterId));

    return {};
  },
  'session.cancel': async ({ sessionId }) =>
    cancelSession(sources.open, sessionId),
  'session.archive': ({ sessionId }) => archiveSession(sources, sessionId),
  'session.unarchive': ({ sessionId }) => unarchiveSession(sources, sessionId),
  'session.savePlan': (input) => saveSessionPlan(sources.open, input),
  'plugin.new': (input) => createPlugin(sources.open, input),
  'session.setConfigOption': (input) => configureSession(sources.open, input),
  'session.rename': (input) => renameSession(sources.open, input),
  ...agentSessionImplementations(sources),
  ...agentRoleImplementations(sources),
});

// What closes a Session's Agent session, and what then opens one again.
const agentSessionImplementations = (
  sources: SessionHandlerSources,
): Pick<
  SessionOperationImplementations,
  'session.reload' | 'session.clear'
> => ({
  'session.reload': (input) => restartSession(sources.open, input, 'reload'),
  'session.clear': (input) => restartSession(sources.open, input, 'clear'),
});

const agentRoleImplementations = (
  sources: SessionHandlerSources,
): Pick<
  SessionOperationImplementations,
  | 'session.declareSubagentRole'
  | 'session.setTodos'
  | 'session.setTodoStep'
  | 'shell.stop'
> => ({
  'session.declareSubagentRole': (input) =>
    declareSubagentRole(sources.open, input),
  'session.setTodos': (input) => setSessionTodos(sources, input),
  'session.setTodoStep': (input) => setSessionTodoStep(sources, input),
  'shell.stop': async (input) => stopShell(sources, input),
});

function feedReads(
  sources: SessionHandlerSources,
): Pick<SessionOperationImplementations, FeedReadId> {
  const feed = createAgentMessageReader(sources);
  const agents = createSessionAgentReader(sources);

  return {
    'session.feed': async (input) => feed(input),
    'session.get': createSessionSnapshotReader(sources),
    'session.listAgents': async (input) => agents(input),
  };
}

const rowReads = (
  sources: SessionHandlerSources,
  list: SessionList,
): Pick<SessionOperationImplementations, Exclude<ReadId, FeedReadId>> => ({
  'session.list': (input) => list.list(input),
  'session.listShells': async ({ sessionId }) =>
    listSessionShells(sources, sessionId),
  'session.diff': (input) => readSessionDiff(sources, input),
  'session.changes': (input) => readSessionChanges(sources, input),
  'session.listBranches': (input) => listSessionBranches(sources, input),
  'session.listSlashCommands': (input, connectionSignal) =>
    listSlashCommands(sources, input, connectionSignal),
});

// A thin Session handler (ADR-0016 §10): the Session configuration module checks and applies the choice.
async function configureSession(
  open: Pick<OpenSessions, 'admit' | 'ready'>,
  input: SessionSetConfigOptionInput,
): Promise<SessionSetConfigOptionOutput> {
  const session = await open.ready(input.sessionId, 'session.setConfigOption');

  open.admit();

  const configOptions = await applySessionConfig(session, input);

  return { configOptions };
}

function queueImplementations(
  sources: SessionHandlerSources,
): Pick<
  SessionOperationImplementations,
  'session.queue' | 'session.submit' | 'session.resumeQueue'
> {
  return {
    'session.queue': (input, connectionSignal) =>
      managePromptQueue(sources, input, connectionSignal),
    'session.resumeQueue': ({ sessionId }) =>
      managePromptQueue(sources, { sessionId, command: { action: 'resume' } }),
    'session.submit': (input) => submitAppPrompt(sources, input),
  };
}
