import type { ConversationSettings } from '@repo/contracts';

export interface VoicePickerProps {
  settings: ConversationSettings;
  disabled: boolean;
  onVoiceChange: (voice: string) => void;
  // Plays the voice's sample from its address.
  onPreviewVoice: (previewUrl: string) => void;
}

// The voices page, in a popover or pushed: the search, and `close`, which every choice calls first.
export type ConversationPageProps = VoicePickerProps & {
  query: string;
  // Absent where the page's header holds the search.
  onQueryChange?: (query: string) => void;
  close: () => void;
};

export const voicePickerCopy = {
  title: 'Voice',
  search: 'Search voices',
  empty: 'No matching voices',
};
