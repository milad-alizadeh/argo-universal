import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

type TerminalCommand = { command: string; args?: string[] | null };

/*
 * ACP names an executable and its argv, yet some Agents send a whole command line as `command` with no argv,
 * as Zed runs every terminal through the shell. Argo runs such a line through the shell too.
 * An executable whose own path holds a space still runs as itself.
 */
export const isCommandLine = (
  { command, args }: TerminalCommand,
  cwd: string,
): boolean =>
  !args?.length &&
  /\s/.test(command.trim()) &&
  !existsSync(resolve(cwd, command));
