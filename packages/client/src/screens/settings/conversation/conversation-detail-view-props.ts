import type {
  ConversationOptionsChange,
  ConversationSettings,
  VoiceLanguage,
} from '@repo/contracts';
import type {
  DeviceMetersState,
  ConversationDeviceChoice,
} from '#features/conversation';
import type { ConversationDevices } from './conversation-devices-section';

export type ConversationSettingsLoad =
  | { status: 'loading' | 'error' | 'disconnected' }
  | { status: 'loaded'; settings: ConversationSettings };

// What the page shows: the Server's Conversation settings, and this Device's own where it carries a Conversation's sound.
export interface ConversationDetailViewState {
  voice: ConversationSettingsLoad;
  // Only where the App can hold a Conversation; elsewhere there is nothing to choose.
  devices?: ConversationDevices;
  // The microphone's and speaker's levels and the speaker's test sound, beside the devices (Paper "Option D").
  meters?: DeviceMetersState;
  // Only where the App can change the microphone's gain.
  adjustsGain?: boolean;
  saving?: boolean;
  error?: string;
}

export interface ConversationDetailViewActions {
  onEnabledChange: (enabled: boolean) => void;
  onProviderChange: (provider: string) => void;
  onVoiceChange: (voice: string) => void;
  onLanguageChange: (language: VoiceLanguage) => void;
  // Plays a voice's sample from its address.
  onPreviewVoice: (previewUrl: string) => void;
  onInstructionsChange: (instructions: string) => void;
  onConversationOptionsChange: (change: ConversationOptionsChange) => void;
  onDevicesChange?: (change: Partial<ConversationDeviceChoice>) => void;
  onRetry: () => void;
  onBack?: () => void;
}

export type ConversationDetailViewProps = ConversationDetailViewState &
  ConversationDetailViewActions;
