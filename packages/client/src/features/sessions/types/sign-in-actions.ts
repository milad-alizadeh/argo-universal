import type { TerminalSignInProps } from './session-callout';

// What a Device can do with an Agent's sign-in: start one, cancel it, and work its terminal.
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
