import type { AgentAuthState } from '@repo/contracts';
import type { TerminalSignInProps } from '../types/session-callout';

export interface SignInActions {
  authenticate: (methodId: string) => void;
  // Why this Device's last attempt failed, until its next one starts.
  failure: string | undefined;
  cancel: () => void;
  output: TerminalSignInProps['terminal']['onOutput'];
  input: TerminalSignInProps['terminal']['onInput'];
  // Opens a page in this Device's browser, not the Server Device's.
  openPage: (url: string) => void;
}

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
