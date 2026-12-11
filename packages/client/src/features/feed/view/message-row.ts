import type { ContentBlock } from '@repo/contracts';
import type { FeedViewItem } from './feed-view';

export type FeedRow = Extract<FeedViewItem, { type: 'row' }>['row'];

type MessageRow = Extract<
  FeedRow,
  {
    sessionUpdate:
      | 'user_message'
      | 'prompt_message'
      | 'agent_message'
      | 'person_transcript'
      | 'voice_transcript';
  }
>;

const messageRows = new Set<string>([
  'user_message',
  'prompt_message',
  'agent_message',
  'person_transcript',
  'voice_transcript',
]);

// Whether a row is a message the Feed draws with its content: the user's, a Prompt's, the Agent's, or what was said on a Conversation.
export const isMessage = (row: FeedRow): row is MessageRow =>
  messageRows.has(row.sessionUpdate);

const isBlankText = (block: ContentBlock): boolean =>
  block.type === 'text' && block.text.trim() === '';

// Whether a message holds anything to see: an Agent often sends a blank chunk between Tool calls.
export const hasVisibleContent = (
  row: Extract<FeedRow, { content: unknown }>,
): boolean => row.content.some((block) => !isBlankText(block));
