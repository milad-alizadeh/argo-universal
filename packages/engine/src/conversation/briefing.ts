import {
  conversationHistoryCharacters,
  readConversationHistory,
  type ConversationHistorySources,
} from '../feed';

/*
 * What the history is to the voice. A Conversation that drops, as it does when the phone goes to the background, briefs
 * its next call with the same history, so without this the voice read the Agent's last result out a second time.
 */
const alreadySaid =
  'The person has already heard or read everything below. Never read any of it out again.';

// What the voice is told before it speaks.
export function briefingOf(
  sources: ConversationHistorySources,
  session: { id: string; title: string; folder: string },
): string {
  const header = `Session: ${session.title}\nWorking folder: ${session.folder}`;

  const history = readConversationHistory(sources, session.id, {
    room:
      conversationHistoryCharacters - header.length - alreadySaid.length - 2,
  });

  return history ? `${header}\n${alreadySaid}\n${history}` : header;
}
