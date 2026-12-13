import type { AgentServer, HandoffHandover, UsageLimit } from '@repo/contracts';
import { limitResetLabel, usageLimitRows } from './usage-limit-rows';

// How much of an Agent's plan is left, as the Handoff dialog and the Feed's limit Notice say it.
export interface AgentStanding {
  // A limit is spent and has not reset: the Agent cannot run a Turn.
  exhausted: boolean;
  // The most used limit with a percentage, such as 18 of the weekly limit.
  usedPercent?: number;
  // The spent limit's name, such as "5-hour limit".
  limitLabel?: string;
  // When the spent limit, or else the most used one, resets: "Resets in 2h 14m".
  resets?: string;
}

// A spent limit reads as all of it used.
const fullPercent = 100;

const spentNow = (limit: UsageLimit, now: Date): boolean =>
  limit.capacity === 'exhausted' &&
  (limit.resetsAt === undefined || Date.parse(limit.resetsAt) > now.getTime());

export function agentStanding(
  limits: readonly UsageLimit[],
  now: Date,
): AgentStanding {
  const spent = limits.find((limit) => spentNow(limit, now));
  const [mostUsed] = usageLimitRows(limits, now);

  return {
    exhausted: spent !== undefined,
    usedPercent: spent ? fullPercent : mostUsed?.usedPercent,
    limitLabel: spent?.label,
    resets: spent ? limitResetLabel(spent, now) : mostUsed?.resets,
  };
}

// One Installed Agent as the Handoff dialog offers it.
export interface HandoffAgent extends Pick<
  AgentServer,
  'id' | 'name' | 'icon'
> {
  standing: AgentStanding;
  // The Session's own Agent, which a Handoff may also start afresh.
  current: boolean;
}

// What the new Agent reads: a summary needs the Session's own Agent to run one more Turn.
export const handoffHandover = (source: AgentStanding): HandoffHandover =>
  source.exhausted ? 'conversation' : 'summary';

// An Agent that is out of credit cannot take the work.
export const canTakeHandoff = (agent: HandoffAgent): boolean =>
  !agent.standing.exhausted;

// The Agent chosen when the dialog opens: the one asked for, else the first other Agent that has credit, else the Session's own.
export function initialHandoffAgent(
  agents: readonly HandoffAgent[],
  asked?: string,
): string | undefined {
  const takers = agents.filter(canTakeHandoff);
  const askedFor = takers.find(({ id }) => id === asked);
  const other = takers.find(({ current }) => !current);

  return (askedFor ?? other ?? takers[0])?.id;
}
