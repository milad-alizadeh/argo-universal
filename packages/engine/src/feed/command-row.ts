import type { FeedUpdate, ToolCallUpdate } from '@repo/contracts';

export type CommandRun = {
  // The Feed row and the Tool call it stands for share one id: a command the person ran is one row.
  rowId: string;
  // The whole block, as the person saw it in the Agent's message.
  command: string;
  cwd: string;
  output: string;
  startedAt: number;
  // Set once the command ends; until then the row stays open and its output grows.
  exitCode?: number | null;
  endedAt?: number;
};

type CommandRow = Extract<FeedUpdate, { sessionUpdate: 'tool_call_update' }>;

const ended = (run: CommandRun): boolean =>
  run.exitCode !== undefined && run.endedAt !== undefined;

const status = (run: CommandRun): ToolCallUpdate['status'] => {
  if (!ended(run)) return 'in_progress';

  return run.exitCode === 0 ? 'completed' : 'failed';
};

/*
 * A block's first line names the row, as a Tool call's title is one line; the card under it holds
 * every line, so what runs is what the person read.
 */
const title = (command: string): string => command.split('\n', 1)[0] ?? command;

/*
 * The Feed row for a command a person pressed Play on. It is drawn as a Shell card, as an Agent's
 * own commands are, and says who ran it so the two are never confused.
 */
export function commandFeedRow(run: CommandRun): CommandRow {
  return {
    id: run.rowId,
    sessionUpdate: 'tool_call_update',
    state: ended(run) ? 'settled' : 'open',
    toolCallId: run.rowId,
    title: title(run.command),
    kind: 'execute',
    status: status(run),
    content: [
      {
        type: 'terminal',
        command: run.command,
        cwd: run.cwd,
        output: run.output,
        ...(ended(run) && {
          exitStatus: { exitCode: run.exitCode ?? undefined },
        }),
      },
    ],
    _meta: {
      argo: {
        ranByPerson: true,
        startedAt: run.startedAt,
        ...(run.endedAt !== undefined && { endedAt: run.endedAt }),
      },
    },
  };
}
