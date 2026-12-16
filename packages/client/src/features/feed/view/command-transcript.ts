import type { ToolCallContent, ToolCallUpdate } from '@repo/contracts';
import { toolCallFacts } from './feed-row-facts';
import type { FeedActivity, FeedToolCall } from './feed-view';
import { unfencedText } from './fenced-text';

// Where a command stands, as its line in a command transcript shows it.
export type CommandState =
  | 'awaiting_approval'
  // Running, with nothing printed yet: an Agent that sends output only at the end stays here until it settles.
  | 'waiting'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'stopped';

// One command of a transcript: the line it ran and what it printed, from a terminal block or from text sent once.
export interface CommandEntry {
  // The command line, or the call's title when the Agent reported no command.
  command: string;
  commandReported: boolean;
  // What the Agent said the command does, when it said more than the command itself.
  description?: string;
  output: string;
  state: CommandState;
  exitCode?: number | null;
  // Content a command returned that is not its printed text, such as an image; drawn under its output.
  otherContent: ToolCallContent[];
}

type TerminalBlock = Extract<ToolCallContent, { type: 'terminal' }>;

const terminalOf = (row: ToolCallUpdate): TerminalBlock | undefined =>
  row.content.find((block) => block.type === 'terminal');

const isText = (block: ToolCallContent): boolean =>
  block.type === 'content' && block.content.type === 'text';

const textOf = (block: ToolCallContent): string =>
  block.type === 'content' && block.content.type === 'text'
    ? unfencedText(block.content.text)
    : '';

// A terminal block holds the output; without one, the text blocks the Agent sent are it.
function outputOf(row: ToolCallUpdate, terminal?: TerminalBlock): string {
  if (terminal) return terminal.output;

  return row.content.filter(isText).map(textOf).join('\n');
}

const isRunning = (row: ToolCallUpdate): boolean =>
  row.status === 'pending' || row.status === 'in_progress';

function runningState(output: string, awaitingApproval: boolean): CommandState {
  if (awaitingApproval) return 'awaiting_approval';

  return output === '' ? 'waiting' : 'running';
}

function settledState(row: ToolCallUpdate): CommandState {
  if (row.status === 'cancelled') return 'stopped';

  return toolCallFacts(row).failed ? 'failed' : 'succeeded';
}

export function commandEntry(
  row: ToolCallUpdate,
  awaitingApproval = false,
): CommandEntry {
  const terminal = terminalOf(row);
  const output = outputOf(row, terminal);
  const facts = toolCallFacts(row);
  const command = facts.command ?? row.title;

  return {
    command,
    commandReported: facts.command !== undefined,
    description:
      facts.agentTitle && facts.agentTitle !== command
        ? facts.agentTitle
        : undefined,
    output,
    state: isRunning(row)
      ? runningState(output, awaitingApproval)
      : settledState(row),
    exitCode: terminal?.exitStatus?.exitCode,
    otherContent: row.content.filter(
      (block) => block.type !== 'terminal' && !isText(block),
    ),
  };
}

export const isCommandCall = (
  activity: FeedActivity,
): activity is FeedToolCall =>
  activity.type === 'tool_call' && toolCallFacts(activity.row).isCommand;

// Consecutive commands draw as one transcript; anything else draws as it always has.
export type TranscriptPart =
  | { type: 'transcript'; id: string; calls: FeedToolCall[] }
  | { type: 'activity'; activity: FeedActivity };

class PartsBuilder {
  public readonly parts: TranscriptPart[] = [];
  private calls: FeedToolCall[] = [];
  // Thoughts draw nothing; one between two commands must not split their transcript.
  private thoughts: FeedActivity[] = [];

  public add(activity: FeedActivity): void {
    if (isCommandCall(activity)) return this.addCommand(activity);

    if (activity.type === 'thought' && this.calls.length > 0) {
      this.thoughts.push(activity);

      return;
    }

    this.close();
    this.parts.push({ type: 'activity', activity });
  }

  public close(): void {
    const [first] = this.calls;

    if (first)
      this.parts.push({
        type: 'transcript',
        id: first.row.id,
        calls: this.calls,
      });

    for (const activity of this.thoughts)
      this.parts.push({ type: 'activity', activity });

    this.calls = [];
    this.thoughts = [];
  }

  private addCommand(call: FeedToolCall): void {
    this.calls.push(call);
    this.thoughts = [];
  }
}

export function transcriptParts(activities: FeedActivity[]): TranscriptPart[] {
  const builder = new PartsBuilder();

  for (const activity of activities) builder.add(activity);

  builder.close();

  return builder.parts;
}

// The last lines of a command's output, so a live or long log draws a bounded preview rather than all of it.
export interface OutputTail {
  text: string;
  hiddenLines: number;
}

export function outputTail(output: string, maxLines: number): OutputTail {
  const trimmed = output.replaceAll('\r\n', '\n').replace(/\n$/, '');
  let start = trimmed.length;
  let kept = 0;

  while (kept < maxLines && start > 0) {
    start = trimmed.lastIndexOf('\n', start - 1);
    kept += 1;

    if (start === -1) return { text: trimmed, hiddenLines: 0 };
  }

  if (start <= 0) return { text: trimmed, hiddenLines: 0 };

  return {
    text: trimmed.slice(start + 1),
    hiddenLines: countLines(trimmed, start),
  };
}

// The lines before `end`, counted without splitting the whole output into an array.
function countLines(text: string, end: number): number {
  let lines = 1;
  let at = text.indexOf('\n');

  while (at !== -1 && at < end) {
    lines += 1;
    at = text.indexOf('\n', at + 1);
  }

  return lines;
}

// The Server keeps a long output's first and last 8 KB as its preview, joined by this line.
const previewCut = '\n…\n';

// Whether the output is the Server's cut preview, so it holds fewer lines than the command printed.
export const isCutPreview = (output: string): boolean =>
  output.includes(previewCut);
