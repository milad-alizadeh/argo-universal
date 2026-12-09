import type { ConversationUpdate } from '@repo/contracts';

// Drops word-only updates while the Server was started with the relay part isolated.
export function conversationRelayGate(): (
  update: ConversationUpdate,
) => ConversationUpdate | undefined {
  const quiet = conversationRelayQuiet();
  let standing = '';

  return (update) => {
    if (!quiet) return update;

    const key = conversationStandingKey(update);

    if (key === standing) return;
    standing = key;

    return update;
  };
}

// Set on the Server process for one measurement. The phone cannot turn this on, and Settings never shows it.
export function conversationRelayQuiet(): boolean {
  return (process.env.ARGO_CONVERSATION_ISOLATE ?? '')
    .split(',')
    .map((item) => item.trim())
    .includes('relay');
}

// What a Conversation update changes besides the words being said.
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
