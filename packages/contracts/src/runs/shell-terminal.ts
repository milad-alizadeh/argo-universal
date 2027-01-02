import { z } from 'zod';

export const ShellTerminal = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  cwd: z.string().min(1),
});

export type ShellTerminal = z.infer<typeof ShellTerminal>;

export const ShellTerminalOpenParams = z.strictObject({
  sessionId: z.string().min(1),
});

export const shellId = z.string().min(1).describe('The shell Terminal ID.');

export const ShellTerminalCloseParams = ShellTerminalOpenParams.extend({
  shellId,
});

// The most a command pressed in the Feed may be, so a fence of pasted output is never typed into a shell.
const longestCommand = 4000;

export const TerminalRunCommandParams = ShellTerminalOpenParams.extend({
  command: z
    .string()
    .min(1)
    .max(longestCommand)
    .describe('The command line, or the whole block, to run.'),
});

export type TerminalRunCommandParams = z.infer<typeof TerminalRunCommandParams>;

export const TerminalRunCommandResult = z.strictObject({
  shellId,
  // The Feed row that shows the command and what it prints.
  rowId: z.string().min(1),
});

export type TerminalRunCommandResult = z.infer<typeof TerminalRunCommandResult>;
