import type {
  AgentOptionsUpdate,
  SessionAgentOptionsInput,
  SessionSlashCommandsInput,
  SessionSlashCommandsOutput,
} from '@repo/contracts';
import { namedParam } from '../named-param';
import type { OpenSessions } from '../open-sessions';
import type { SessionSources } from '../session-sources';
import { agentOptionsUpdates } from './agent-options';
import { savedAgentOptions } from './agent-options-input';
import type { AgentOptionsSources } from './agent-options-shared';

type ListSources = AgentOptionsSources &
  Pick<SessionSources, 'readSession'> & {
    open: Pick<OpenSessions, 'session' | 'subscribe' | 'context'>;
  };

// The Session's Agent and Project, or the ones the caller named.
function ownerOf(
  sources: ListSources,
  { sessionId, projectId, agent }: SessionSlashCommandsInput,
): SessionAgentOptionsInput {
  if (sessionId !== undefined) {
    const session = sources.readSession(sessionId);

    return { projectId: session.projectId, agent: session.agent };
  }

  return {
    projectId: namedParam(projectId, 'Pass sessionId, or projectId and agent.'),
    agent: namedParam(agent, 'Pass sessionId, or projectId and agent.'),
  };
}

// The discovery the Composer runs for a new Session in the Project; its last update holds the commands it saved.
async function discoveredCommands(
  sources: ListSources,
  owner: SessionAgentOptionsInput,
  signal?: AbortSignal,
): Promise<AgentOptionsUpdate['commands']> {
  let commands: AgentOptionsUpdate['commands'] = null;

  for await (const update of agentOptionsUpdates(sources, owner, signal))
    commands = update.commands ?? commands;

  return commands;
}

/*
 * The Slash commands an Agent runs as typed: a live Session's own report, else what its Agent last reported in the
 * Project, else a fresh discovery there. Skills are among them, each as the Agent's harness loads it.
 */
export async function listSlashCommands(
  sources: ListSources,
  input: SessionSlashCommandsInput,
  signal?: AbortSignal,
): Promise<SessionSlashCommandsOutput> {
  const owner = ownerOf(sources, input);

  const live =
    input.sessionId === undefined
      ? undefined
      : sources.open.context(input.sessionId)?.slashCommands;

  const commands =
    live ??
    savedAgentOptions(sources, owner).commands ??
    (await discoveredCommands(sources, owner, signal));

  return { ...owner, commands: commands ?? [] };
}
