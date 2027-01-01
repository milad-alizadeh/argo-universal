import type { RunsInput } from './runs-input';
import type { ShellTerminals } from './shell-terminals';
import { terminalCommands } from './terminal-commands';
import type { TerminalParts } from './terminal-lifecycle';
import { TerminalSessions } from './terminal-sessions';

// Everything the Terminal side of a Checkout is built from: its Sessions and the commands typed into its shells.
export const terminalParts = (
  shells: ShellTerminals,
  input: RunsInput,
): TerminalParts => ({
  shells,
  sessions: new TerminalSessions(input.database),
  commands: terminalCommands(shells, input),
});
