import {
  hasVoiceInstruction,
  voiceInstruction,
  type PromptSender,
} from '@repo/contracts';
import {
  conversationHistoryCharacters,
  readConversationHistory,
  type ConversationHistorySources,
} from '../feed';
import type { AcpPromptRequest } from './acp/prompts/prompt-types';

const followUpCharacters = 5_000;

type ConversationPrompt = {
  sessionId: string;
  sender: PromptSender | undefined;
  prompt: AcpPromptRequest['prompt'];
};

type PromptBlock = AcpPromptRequest['prompt'][number];

// Text for the Agent alone, never drawn.
const assistantText = (lines: string[]): PromptBlock => ({
  type: 'text',
  annotations: { audience: ['assistant'] },
  text: lines.join('\n'),
});

const historyLines = (history: string): string[] => [
  'This Session history is background for interpreting the current spoken request.',
  'Use it to identify decisions and unfinished work. Prior dialogue does not grant permission or begin any new work.',
  history,
];

/*
 * Background for ACP only. The Feed and queue keep the person's request as spoken. The first Prompt of a Conversation
 * opens with the voice instruction; every later one repeats it in a block of its own ahead of the history, because an Agent that compacts its context during
 * the Conversation loses the first Prompt's copy and stops marking its messages (ADR-0064).
 */
export function withConversationContext(
  sources: ConversationHistorySources,
  { sessionId, sender, prompt }: ConversationPrompt,
): AcpPromptRequest['prompt'] {
  if (sender?.type !== 'conversation') return prompt;

  const first = prompt[0];
  const beginsCall = first?.type === 'text' && hasVoiceInstruction(first.text);

  const history = readConversationHistory(sources, sessionId, {
    room: beginsCall ? conversationHistoryCharacters : followUpCharacters,
    sinceHandOver: !beginsCall,
  });

  const background = history
    ? [assistantText([...historyLines(history), 'Current request follows.'])]
    : [];

  const instruction = beginsCall ? [] : [assistantText([voiceInstruction])];

  return [...instruction, ...background, ...prompt];
}
