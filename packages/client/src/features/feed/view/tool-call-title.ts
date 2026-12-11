import {
  type CommandAction,
  isToolCallRunning,
  type ToolCallUpdate,
} from '@repo/contracts';
import { toolCallFacts } from './feed-row-facts';
import { mcpToolTitle } from './mcp-tool-call';

function readPath(row: ToolCallUpdate): string | undefined {
  if (row.kind !== 'read') return undefined;

  return toolCallFacts(row).location;
}

function commandLabel(row: ToolCallUpdate): string | undefined {
  const facts = toolCallFacts(row);

  if (facts.explores) return undefined;

  return facts.command && withoutLeadingCd(facts.command.trim());
}

// Agents open commands by changing into the Checkout, a long absolute path hiding what differs; a relative cd stays.
const leadingCd = /^cd\s+(?:"\/[^"]*"|'\/[^']*'|\/\S*)\s*(?:;|&&)\s*(?=\S)/;

const withoutLeadingCd = (command: string): string =>
  command.replace(leadingCd, '');

const actionTitles: Partial<
  Record<CommandAction['type'], (action: CommandAction) => string>
> = {
  read: (action): string => (action.path ? `Read ${action.path}` : 'Read file'),
  search: (action): string =>
    `Search${searchQuery(action)}${searchPath(action)}`,
  list: (action): string =>
    action.path ? `List ${action.path}` : 'List files',
};

function searchQuery(action: CommandAction): string {
  return action.query ? ` for ${action.query}` : '';
}

function searchPath(action: CommandAction): string {
  return action.path ? ` in ${action.path}` : '';
}

function actionTitle(action: CommandAction, fallback: string): string {
  return actionTitles[action.type]?.(action) ?? fallback;
}

function commandTitle(row: ToolCallUpdate): string {
  const { agentTitle } = toolCallFacts(row);

  if (agentTitle) return agentTitle;

  if (isToolCallRunning(row)) return 'Running command';

  return settledCommandTitle(row);
}

function settledCommandTitle(row: ToolCallUpdate): string {
  return row.status === 'cancelled' ? 'Stopped command' : 'Ran command';
}

function impliedToolTitle(row: ToolCallUpdate): string {
  const path = readPath(row);

  return path ? `Read ${path}` : commandTitle(row);
}

const approvalTitle = (row: ToolCallUpdate): string =>
  toolCallFacts(row).agentTitle ?? row.title;

export function namedToolCallTitle(row: ToolCallUpdate): string | undefined {
  return toolCallFacts(row).operation?.label ?? mcpToolTitle(row);
}

// A title that is the command itself can be dozens of lines. The row keeps the first.
const oneLine = (title: string): string => {
  if (!title.includes('\n')) return title;

  const line = title.split('\n').find((part) => part.trim());

  return (line ?? title).trim();
};

export function toolCallTitle(
  row: ToolCallUpdate,
  awaitingApproval?: boolean,
  showCommand?: boolean,
): string {
  return oneLine(
    namedToolCallTitle(row) ??
      fallbackTitle(row, awaitingApproval, showCommand),
  );
}

function fallbackTitle(
  row: ToolCallUpdate,
  awaitingApproval?: boolean,
  showCommand?: boolean,
): string {
  return awaitingApproval
    ? approvalTitle(row)
    : shownToolTitle(row, showCommand);
}

function shownToolTitle(row: ToolCallUpdate, showCommand?: boolean): string {
  return (showCommand ? commandLabel(row) : undefined) || titleFor(row);
}

function titleFor(row: ToolCallUpdate): string {
  if (toolCallFacts(row).isEdit && isToolCallRunning(row))
    return editTitle(row);

  return standardTitle(row);
}

function standardTitle(row: ToolCallUpdate): string {
  const { actions } = toolCallFacts(row);

  return actions.length
    ? actions.map((action) => actionTitle(action, row.title)).join(', ')
    : impliedToolTitle(row);
}

function editTitle(row: ToolCallUpdate): string {
  return toolCallFacts(row).description || row.title.trim() || 'Editing file';
}
