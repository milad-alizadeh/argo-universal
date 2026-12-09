import type { ConversationHistorySources } from '../feed';
import { createSessionReader } from '../sessions';
import { briefingOf } from './briefing';
import { FakeConversationProvider } from './fake-provider';
import type { CodexAuth } from './providers/gpt-live/codex-auth';
import { createGptLiveProvider } from './providers/gpt-live/gpt-live-provider';
import {
  conversationProvidersOf,
  type ConversationProviders,
} from './providers/conversation-providers';

// The Conversation providers a Server has unless it is given one: the fake for development when asked for, otherwise GPT-Live, the default.
export function defaultConversationProviders(
  environment: NodeJS.ProcessEnv,
  auth?: CodexAuth,
  missedPong?: () => void,
): ConversationProviders {
  return conversationProvidersOf(
    environment.ARGO_CONVERSATION_PROVIDER === 'fake'
      ? [new FakeConversationProvider()]
      : [
          createGptLiveProvider({
            ...(auth && { auth }),
            ...(missedPong && { missedPong }),
          }),
        ],
  );
}

// What the voice is told about a Session before it speaks: its title, working folder and recent Feed.
export function sessionBriefing(
  sources: ConversationHistorySources,
): (sessionId: string) => string {
  const read = createSessionReader(sources.database);

  return (sessionId) => {
    const { title, checkout } = read(sessionId);

    return briefingOf(sources, { id: sessionId, title, folder: checkout.path });
  };
}
