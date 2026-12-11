import type { ConversationUpdate } from './index';

// What a Conversation update changes besides the words being said. Partials move many times a second; this does not.
export function conversationStandingKey(update: ConversationUpdate): string {
  const call = update.conversation;
  const ended = update.ended;

  return [
    call?.conversationId ?? '',
    call?.sessionId ?? '',
    call?.status ?? '',
    call?.state ?? '',
    call?.trouble ?? '',
    call?.startedAt ?? '',
    call?.limit?.remaining ?? '',
    call?.limit?.resetsAt ?? '',
    ended?.conversationId ?? '',
    ended?.sessionId ?? '',
    ended?.reason ?? '',
    update.enabled ? '1' : '0',
    String(update.volume),
    String(update.microphoneGain),
  ].join('\u001f');
}
