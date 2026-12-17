import type { AgentAuthState } from '@repo/contracts';
import type { TerminalSignInProps } from '../types/session-callout';
import type { SignInActions } from '../types/sign-in-actions';

// Closing the terminal before its command exits cancels the sign-in, which counts as a failure.
export function terminalOf(
  state: AgentAuthState,
  actions: SignInActions,
): TerminalSignInProps | undefined {
  const method = state.methods.find(({ id }) => id === state.pending?.methodId);
  const page = state.pending?.url;

  return method?.type === 'terminal'
    ? {
        title: method.name,
        onClose: actions.cancel,
        terminal: terminalActions(actions),
        ...(page && { onOpenPage: () => actions.openPage(page) }),
      }
    : undefined;
}

const terminalActions = (
  actions: SignInActions,
): TerminalSignInProps['terminal'] => ({
  onOutput: actions.output,
  onInput: actions.input,
  onFailure: async () => actions.cancel(),
});
