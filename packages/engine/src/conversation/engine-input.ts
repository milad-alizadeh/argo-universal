import type { ConversationHistorySources } from '../feed';
import { createSessionReader } from '../sessions';
import { briefingOf } from './briefing';
import type { ProviderVoices } from './conversation-settings';
import { FakeConversationProvider } from './fake-provider';
import {
  conversationProvidersOf,
  type ConversationProviders,
} from './providers/conversation-providers';
import type { CodexAuth } from './providers/gpt-live/codex-auth';
import { createGptLiveProvider } from './providers/gpt-live/gpt-live-provider';
import type { GrokSignIn } from './providers/grok/grok-credential';
import {
  createGrokProvider,
  type GrokProvider,
} from './providers/grok/grok-provider';

export type DefaultConversationProviders = {
  environment: NodeJS.ProcessEnv;
  auth?: CodexAuth;
  missedPong?: () => void;
  voices?: ProviderVoices;
  readSignIn?: GrokSignIn;
};

// Production passes the Server's voice store. Tests pass their own. There is no silent in-memory default.
function grokOf(input: DefaultConversationProviders): GrokProvider {
  if (input.voices === undefined) {
    throw new Error('Grok voice keeps its choice on the Server.');
  }

  return createGrokProvider({
    environment: input.environment,
    voices: input.voices,
    ...(input.readSignIn && { readSignIn: input.readSignIn }),
  });
}

// The Conversation providers a Server has unless it is given one: the fake when asked for, otherwise GPT-Live, the default, then Grok voice.
export function defaultConversationProviders(
  input: DefaultConversationProviders,
): ConversationProviders {
  return conversationProvidersOf(
    input.environment.ARGO_CONVERSATION_PROVIDER === 'fake'
      ? [new FakeConversationProvider()]
      : [
          createGptLiveProvider({
            ...(input.auth && { auth: input.auth }),
            ...(input.missedPong && { missedPong: input.missedPong }),
          }),
          grokOf(input),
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
