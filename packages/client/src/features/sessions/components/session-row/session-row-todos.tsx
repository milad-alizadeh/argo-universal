import type { SessionInfo } from '@repo/contracts';
import { sessionStatusDot } from '../../session-status-dot';

type Plan = NonNullable<SessionInfo['plan']>;

export type SessionWork = Pick<
  SessionInfo,
  'plan' | 'status' | 'shells' | 'subagents'
>;

function progressLabel({ done, inProgress = 0, total }: Plan): string {
  const complete = `Todos: ${done} of ${total} complete`;

  return inProgress > 0 ? `${complete}, ${inProgress} in progress` : complete;
}

type TodoPie = ReturnType<typeof sessionStatusDot> & {
  progress: number;
  accessibilityLabel: string;
};

export function sessionTodoPie(session: SessionWork): TodoPie | undefined {
  const { plan, status, shells, subagents } = session;

  if (!plan || plan.total <= 0 || plan.done >= plan.total) return undefined;

  const dotStatus =
    status === 'idle' && (shells.running > 0 || subagents.running > 0)
      ? 'running'
      : status;

  return {
    ...sessionStatusDot(dotStatus),
    progress: plan.done / plan.total,
    accessibilityLabel: progressLabel(plan),
  };
}
