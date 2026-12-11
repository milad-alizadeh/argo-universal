import {
  agentReportsCommand,
  type SessionPromptInput,
  type SessionRestart,
} from '@repo/contracts';
import { reportedSlashCommands } from '../configuration';
import type { HandlerSources } from '../session-sources';
import { namedRestart } from './argo-slash-commands';

type RestartSources = HandlerSources<
  'database' | 'findWriter',
  'context' | 'queued'
>;

// The restart a submitted Prompt runs instead of reaching the Agent; the Agent's commands are read only for a Prompt that names one.
export function submittedRestart(
  sources: RestartSources,
  { sessionId, prompt }: SessionPromptInput,
): SessionRestart | undefined {
  const restart = namedRestart(prompt);

  if (!restart) return undefined;

  const { agent, projectId } = sources.open.queued(sessionId);

  const commands = reportedSlashCommands(sources, {
    sessionId,
    agent,
    projectId,
  });

  // An Agent that reports the name runs its own command, as the Composer's menu offered it.
  return agentReportsCommand(commands, restart) ? undefined : restart;
}
