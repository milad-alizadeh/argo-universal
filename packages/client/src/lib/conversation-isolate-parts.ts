import type { ConversationUpdate } from '@repo/contracts';

// Parts a local measurement build can turn off. `drawing` is the call with nothing painted: the glow and the row.
export type ConversationIsolatePart = 'glow' | 'levels' | 'row' | 'state';

const visual = new Set<ConversationIsolatePart>(['glow', 'row']);

// `argument` is the comma list from the launch argument or Documents/conversation-isolate.txt.
export function conversationPartDisabled(
  argument: string,
  part: ConversationIsolatePart,
): boolean {
  const parts = new Set(
    argument
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  );

  if (parts.has('all') || parts.has(part)) return true;

  return visual.has(part) && parts.has('drawing');
}

// Drops word-only updates while state is isolated, and strips the words from the ones it keeps.
export function conversationUpdateGate(
  quiet: boolean,
): (update: ConversationUpdate) => ConversationUpdate | undefined {
  let standing = '';

  return (update) => {
    if (!quiet) return update;

    const next = { ...update, partials: [] };
    const key = conversationStandingKey(next);

    if (key === standing) return;
    standing = key;

    return next;
  };
}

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
