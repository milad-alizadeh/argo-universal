import type {
  AgentOptionsUpdate,
  SessionAgentOptionsInput,
  SessionSlashCommandsInput,
  SessionSlashCommandsOutput,
  SlashCommand,
} from '@repo/contracts';
import { namedParam } from '../named-param';
import type { OpenSessions } from '../open-sessions';
import type { SessionSources } from '../session-sources';
import { agentOptionsUpdates } from './agent-options';
import { savedAgentOptions } from './agent-options-input';
import type { AgentOptionsSources } from './agent-options-shared';

const ownerRefusal = 'Pass sessionId, or projectId and agent.';

type ReportedSources = Pick<SessionSources, 'database' | 'findWriter'> & {
  open: Pick<OpenSessions, 'context'>;
};

// The Slash commands a Session's reader is shown: its live Agent's, or until it reports, those saved for its Agent and Project.
export function reportedSlashCommands(
  sources: ReportedSources,
  owner: SessionAgentOptionsInput,
): SlashCommand[] | null {
  const live =
    owner.sessionId === undefined
      ? undefined
      : sources.open.context(owner.sessionId)?.slashCommands;

  return live ?? savedAgentOptions(sources, owner).commands;
}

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
    projectId: namedParam(projectId, ownerRefusal),
    agent: namedParam(agent, ownerRefusal),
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

  const commands =
    reportedSlashCommands(sources, { ...owner, sessionId: input.sessionId }) ??
    (await discoveredCommands(sources, owner, signal));

  return { ...owner, commands: commands ?? [] };
}
