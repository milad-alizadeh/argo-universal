import { createContext } from 'react';

export interface ConversationFrameSignal {
  active: boolean;
  level: () => number;
}

export const ConversationFrameContext =
  createContext<ConversationFrameSignal | null>(null);
