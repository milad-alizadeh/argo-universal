import { VoiceLanguage } from '@repo/contracts';
import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import type * as React from 'react';
import type { ConversationDetailViewProps } from './conversation-detail-view-props';
import {
  isProviderUsable,
  providerReason,
  providerRow,
} from './conversation-provider-row';
import { settingsOf, waiting } from './conversation-settings-state';
import { HeldTextRow } from './voice-held-rows';
import { appLocale, languageChoices } from './voice-languages';
import { VoicePicker } from './voice-picker';

const chatgptAccountFooter =
  'The voice and the language are kept on your ChatGPT account. The next Conversation uses them and these instructions.';

const serverFooter =
  'The voice and the language are kept on this Server. The next Conversation uses them and these instructions.';

// While the chosen provider cannot be used, its reason takes the footnote: no call starts until it is fixed.
const conversationFooter = (props: ConversationDetailViewProps): string =>
  providerReason(props) ?? voiceKeptFooter(props);

// GPT-Live keeps its voice and language on the ChatGPT account. Grok voice keeps both on this Server.
const voiceKeptFooter = (props: ConversationDetailViewProps): string =>
  settingsOf(props).provider === 'grok' ? serverFooter : chatgptAccountFooter;

// Who speaks on the next call, and what it is told: the provider, the voice, the language, the instructions and the opening note.
export const conversationSection = (
  props: ConversationDetailViewProps,
): React.JSX.Element => (
  <FieldGroup.Section
    key="voice"
    title="Voice and instructions"
    footer={conversationFooter(props)}
  >
    {providerRow(props)}
    {pickerRow(props)}
    {languageRow(props)}
    {instructionsRow(props)}
    {openingRow(props)}
  </FieldGroup.Section>
);

const openingRow = (props: ConversationDetailViewProps): React.JSX.Element => (
  <HeldTextRow
    key="opening"
    title="Opening note"
    placeholder="What the voice knows when the Conversation starts"
    value={settingsOf(props).options.opening}
    disabled={waiting(props)}
    onCommit={(opening) => props.onConversationOptionsChange({ opening })}
  />
);

const pickerRow = (props: ConversationDetailViewProps): React.JSX.Element => (
  <VoicePicker
    key="voice"
    settings={settingsOf(props)}
    disabled={waiting(props) || !isProviderUsable(props)}
    onVoiceChange={props.onVoiceChange}
    onPreviewVoice={props.onPreviewVoice}
  />
);

// The language the person speaks, as Codex desktop offers it; it decides which voices are listed.
const languageRow = (props: ConversationDetailViewProps): React.JSX.Element => (
  <FieldGroup.Picker
    key="language"
    title="Language"
    presentation="menu"
    value={settingsOf(props).language}
    options={languageChoices(appLocale())}
    disabled={waiting(props)}
    onValueChange={(language) =>
      props.onLanguageChange(VoiceLanguage.parse(language))
    }
  />
);

const instructionsRow = (
  props: ConversationDetailViewProps,
): React.JSX.Element => (
  <HeldTextRow
    key="instructions"
    title="Instructions for every Conversation"
    placeholder="Call me Sam. Keep answers short."
    value={settingsOf(props).instructions}
    disabled={waiting(props)}
    onCommit={props.onInstructionsChange}
  />
);
