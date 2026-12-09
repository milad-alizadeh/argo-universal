import { createContext } from 'react';

export interface ConversationFrameSignal {
  active: boolean;
  level: () => number;
  // Whether the person muted their microphone; the rim turns red while it is.
  muted: boolean;
}

export const ConversationFrameContext =
  createContext<ConversationFrameSignal | null>(null);
