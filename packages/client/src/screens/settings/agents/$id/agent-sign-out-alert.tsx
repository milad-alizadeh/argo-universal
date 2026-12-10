import type { AgentAccount } from '@repo/contracts';
import { Alert, type AlertAction } from '@repo/kit/primitives/overlays/alert';
import type * as React from 'react';
import { useState } from 'react';
import { accountSignOutCopy } from './agent-account-sections';

export interface AgentSignOutQuestion {
  agentName: string;
  serverName: string;
  account: AgentAccount;
  onSignOut: () => void;
}

const terminalWarning = ({ cli, sharesCliSignIn }: AgentAccount): string[] =>
  cli && sharesCliSignIn
    ? [`This also signs out ${cli} in Terminal on this Mac.`]
    : [];

const runningWarning = ({
  agentName,
  account: { runningSessions, sharesCliSignIn },
}: AgentSignOutQuestion): string[] => {
  if (runningSessions === 0) return [];

  if (!sharesCliSignIn)
    return ['Sessions that started on this account may stop.'];

  const sessions = runningSessions === 1 ? 'Session' : 'Sessions';

  return [`${runningSessions} ${sessions} using ${agentName} may stop.`];
};

const actions = (onSignOut: () => void): AlertAction[] => [
  { label: 'Cancel', role: 'cancel' },
  { label: accountSignOutCopy.signOut, tone: 'danger', onPress: onSignOut },
];

// The question, and the press that opens it.
export function useSignOutAsk(
  question: AgentSignOutQuestion,
): readonly [() => void, React.JSX.Element] {
  const [open, onOpenChange] = useState(false);

  const alert = (
    <Alert
      open={open}
      onOpenChange={onOpenChange}
      title={`Sign out of ${question.agentName} on ${question.serverName}?`}
      message={
        [
          ...terminalWarning(question.account),
          ...runningWarning(question),
        ].join(' ') || undefined
      }
      actions={actions(question.onSignOut)}
    />
  );

  return [() => onOpenChange(true), alert];
}
