import type {
  ConversationOptionsChange,
  ConversationSettingsChange,
} from '@repo/contracts';
import type { ConversationDetailViewProps } from './conversation-detail-view';

// What the page can ask of the App: change a setting, hear a voice's sample, load the settings again.
export interface ConversationSettingsActions {
  change: (change: ConversationSettingsChange) => void;
  setInstructions: (instructions: string) => void;
  setConversationOptions: (change: ConversationOptionsChange) => void;
  preview: (previewUrl: string) => void;
  retry: () => void;
}

export type ConversationSettingsControls = Pick<
  ConversationDetailViewProps,
  | 'onEnabledChange'
  | 'onProviderChange'
  | 'onVoiceChange'
  | 'onLanguageChange'
  | 'onPreviewVoice'
  | 'onInstructionsChange'
  | 'onConversationOptionsChange'
  | 'onRetry'
>;

// The page's controls: a picked voice and language go to the person's account for the next Conversation.
export const controlsOf = (
  actions: ConversationSettingsActions,
): ConversationSettingsControls => ({
  onEnabledChange: (enabled) => actions.change({ enabled }),
  onProviderChange: (provider) => actions.change({ provider }),
  onVoiceChange: (voice) => actions.change({ voice }),
  onLanguageChange: (language) => actions.change({ language }),
  onPreviewVoice: actions.preview,
  onInstructionsChange: actions.setInstructions,
  onConversationOptionsChange: actions.setConversationOptions,
  onRetry: actions.retry,
});
