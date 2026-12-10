import {
  defaultConversationOptions,
  type ConversationSettings,
} from '@repo/contracts';
import type { ConnectionState } from '#features/connection';
import type {
  ConversationDetailViewProps,
  ConversationSettingsLoad,
} from './conversation-detail-view-props';

export interface ConversationSettingsQuery {
  data?: ConversationSettings;
  isError: boolean;
  refetch: () => void;
}

const settledState = (
  query: ConversationSettingsQuery,
): ConversationSettingsLoad =>
  query.data
    ? { status: 'loaded', settings: query.data }
    : { status: query.isError ? 'error' : 'loading' };

// A Connection resuming after a background close keeps the last loaded settings on screen.
export const conversationLoadState = (
  connection: ConnectionState,
  query: ConversationSettingsQuery,
): ConversationSettingsLoad =>
  connection === 'open' || connection === 'resuming'
    ? settledState(query)
    : { status: 'disconnected' };

const nothing: ConversationSettings = {
  enabled: false,
  provider: null,
  voice: null,
  language: 'auto',
  providers: [],
  voices: [],
  instructions: '',
  options: defaultConversationOptions,
};

// What is chosen and offered; nothing until the Server has answered.
export const settingsOf = (
  props: ConversationDetailViewProps,
): ConversationSettings =>
  props.voice.status === 'loaded' ? props.voice.settings : nothing;

export const waiting = (props: ConversationDetailViewProps): boolean =>
  props.voice.status !== 'loaded' || props.saving === true;

export const chosenProvider = (
  settings: ConversationSettings,
): ConversationSettings['providers'][number] | undefined =>
  settings.providers.find(({ id }) => id === settings.provider);
