import type { ConversationEnvironment } from '../types/conversation-environment';

// SPIKE (latency on a phone): a page carries a call through the browser's own pieces, so it has no phone environment.
export const phoneConversationEnvironment: ConversationEnvironment | null =
  null;

export const phoneVoiceLevel = (): number => 0;

export const readPhoneLevelsInBackground = (_reads: boolean): void => {
  // A page shows no Live Activity.
};
