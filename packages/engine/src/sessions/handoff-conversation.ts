import type {
  AgentMessage,
  ContentBlock,
  PromptMessage,
  SessionUpdate,
  ToolCallUpdate,
  UserMessage,
} from '@repo/contracts';
import type { Database } from '@repo/db';
import { feedRow } from '@repo/db/schema';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { type FeedDeps, readFeedRows, storedFeedColumns } from '../feed';

type ConversationSources = Pick<FeedDeps, 'findFeed' | 'findWriter'> & {
  database: Database;
};

type ConversationRow =
  | UserMessage
  | PromptMessage
  | AgentMessage
  | ToolCallUpdate;

const conversationKinds = [
  'user_message',
  'prompt_message',
  'agent_message',
  'tool_call_update',
] as const satisfies readonly ConversationRow['sessionUpdate'][];

const kinds: ReadonlySet<string> = new Set(conversationKinds);

const isConversationRow = (row: SessionUpdate): row is ConversationRow =>
  kinds.has(row.sessionUpdate);

/*
 * The conversation as another Agent reads it when the Session's own Agent cannot write a summary: the person's Prompts,
 * Prompts other senders sent, the Agent's messages, and one line per Tool call. Thoughts and Tool output are left out,
 * so it stays readable and as small as the history allows.
 */
export function conversationDocument(
  sources: ConversationSources,
  sessionId: string,
  title: string,
): string {
  const rows = conversationRows(sources, sessionId);

  return [
    `# Conversation: ${title}`,
    '',
    'The Agent that held this Session could not run another Turn, so Argo wrote its conversation from the Feed. Continue the work it describes in this Checkout. Tool calls are listed by title only; read the files for their current state.',
    '',
    ...rows.flatMap(entry),
  ].join('\n');
}

function conversationRows(
  sources: ConversationSources,
  sessionId: string,
): ConversationRow[] {
  const stored = sources.database
    .select(storedFeedColumns)
    .from(feedRow)
    .where(
      and(
        eq(feedRow.sessionId, sessionId),
        inArray(feedRow.sessionUpdate, [...conversationKinds]),
      ),
    )
    .orderBy(asc(feedRow.position))
    .all();

  // A row that no longer reads is left out: the rest of the conversation is still worth handing over.
  const { rows } = readFeedRows(sources, sessionId, {
    stored,
    keep: isConversationRow,
  });

  return rows.toSorted((first, second) => first.position - second.position);
}

function entry(row: ConversationRow): string[] {
  switch (row.sessionUpdate) {
    case 'user_message':
      return message('Person', row.content);
    case 'prompt_message':
      return message(promptSpeaker(row), row.content);
    case 'agent_message':
      return message('Agent', row.content);
    case 'tool_call_update':
      return [`- Tool call: ${row.title} (${row.status})`, ''];
  }
}

// A Conversation's Prompts are the person's own words, spoken to the voice.
function promptSpeaker({ _meta }: PromptMessage): string {
  const { sender } = _meta.argo;

  return 'title' in sender ? `Prompt from ${sender.title}` : 'Person';
}

function message(speaker: string, content: readonly ContentBlock[]): string[] {
  const text = content
    .flatMap((block) => blockText(block) || [])
    .join('\n\n')
    .trim();

  return text ? [`## ${speaker}`, '', text, ''] : [];
}

function blockText(block: ContentBlock): string {
  switch (block.type) {
    case 'text':
      return block.text;
    case 'resource_link':
      return `[Attached: ${block.name}](${block.uri})`;
    case 'image':
      return '[Image]';
    default:
      return '';
  }
}
