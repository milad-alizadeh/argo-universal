import type { Subagent } from '@repo/contracts';
import { formatElapsed } from '@repo/kit/format-elapsed';

const thousand = 1_000;

export function tokensLabel(tokens: number | null): string | null {
  if (tokens === null) return null;

  if (tokens < thousand) return `${tokens} tokens`;

  return `${Number((tokens / thousand).toFixed(1))}k tokens`;
}

// How long the Subagent has been working, or how long it took once it finished.
export function subagentElapsedMs(
  subagent: Subagent,
  now: number,
): number | null {
  if (subagent.state === 'idle') return subagent.durationMs;

  if (subagent.startedAt === null) return null;

  return now - subagent.startedAt;
}

const finishedLabel = (subagent: Subagent): string =>
  subagent.stopReason === 'cancelled' ? 'Cancelled' : 'Finished';

// What the Subagent is doing, in a word: the list row and the Feed's meta line both name it.
export function subagentStateLabel(subagent: Subagent): string {
  if (subagent.state === 'requires_action') return 'Needs input';

  return subagent.state === 'idle' ? finishedLabel(subagent) : 'Running';
}

// The parts of a row's line, leaving out what the Agent did not send.
export const joined = (parts: (string | null)[]): string =>
  parts.filter((part) => part !== null).join(' · ');

function durationLabel(subagent: Subagent, now: number): string {
  const elapsed = subagentElapsedMs(subagent, now);

  return elapsed === null ? '—' : formatElapsed(elapsed);
}

export function subagentModel(subagent: Subagent): string | null {
  return subagent.model
    ? subagent.model.charAt(0).toUpperCase() + subagent.model.slice(1)
    : null;
}

export function subagentMetrics(
  subagent: Subagent,
  includeModel = true,
): string {
  return joined([
    includeModel ? subagentModel(subagent) : null,
    tokensLabel(subagent.tokens),
  ]);
}

export function subagentSupporting(subagent: Subagent, now: number): string {
  return joined([
    subagentModel(subagent),
    subagent.state === 'running' ? null : subagentStateLabel(subagent),
    subagent.state === 'requires_action' ? null : durationLabel(subagent, now),
    tokensLabel(subagent.tokens),
  ]);
}
