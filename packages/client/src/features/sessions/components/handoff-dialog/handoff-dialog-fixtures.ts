import type { AgentStanding, HandoffAgent } from '../../utils/handoff-agents';
import type { HandoffDialogProps } from './handoff-dialog';

type HandoffState = Pick<
  HandoffDialogProps,
  'open' | 'agents' | 'selected' | 'source' | 'pending' | 'turnRunning'
>;

const fresh: AgentStanding = {
  exhausted: false,
  usedPercent: 18,
  resets: 'Resets in 4d 2h',
};

const spent: AgentStanding = {
  exhausted: true,
  usedPercent: 100,
  limitLabel: '5-hour limit',
  resets: 'Resets in 2h 14m',
};

const unknown: AgentStanding = { exhausted: false };

const agent = (
  name: string,
  standing: AgentStanding,
  current = false,
): HandoffAgent => ({ id: name.toLowerCase(), name, standing, current });

// The Session's own Agent still has credit, so it writes a summary first.
export const summaryHandover = {
  open: true,
  agents: [
    agent('Atlas', { ...fresh, usedPercent: 62 }, true),
    agent('Nova', fresh),
    agent('Orbit', unknown),
  ],
  selected: 'nova',
  source: { name: 'Atlas', standing: { ...fresh, usedPercent: 62 } },
  pending: false,
} satisfies HandoffState;

// The Session's own Agent is out of credit: the new Agent reads a transcript of the whole Session, and the dialog warns of the cost.
export const limitReached = {
  ...summaryHandover,
  agents: [
    agent('Atlas', spent, true),
    agent('Nova', fresh),
    agent('Orbit', unknown),
  ],
  source: { name: 'Atlas', standing: spent },
} satisfies HandoffState;

// Every Agent is out of credit, so none can take the work.
export const noAgentLeft = {
  ...limitReached,
  agents: [agent('Atlas', spent, true), agent('Nova', spent)],
  selected: undefined,
} satisfies HandoffState;

// A Turn runs in the Session: Handoff waits for it to end.
export const turnRunning = {
  ...summaryHandover,
  turnRunning: true,
} satisfies HandoffState;

export const handingOff = {
  ...summaryHandover,
  pending: true,
} satisfies HandoffState;
