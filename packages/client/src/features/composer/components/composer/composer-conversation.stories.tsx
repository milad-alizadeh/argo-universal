import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { action } from 'storybook/actions';
import { SessionColumn } from '#lib/product/session-column';
import { composerProps } from '../../../../../mocks/composer-mock';
import { Composer } from './composer';
import {
  bandBlockedComposer,
  bandReconnectingComposer,
} from './composer-conversation-band-fixtures';
import {
  callElsewhereComposer,
  conversationBothMutedComposer,
  conversationComposer,
  conversationDraftComposer,
  conversationConnectingComposer,
  conversationMicMutedComposer,
  conversationReadyComposer,
  conversationSpeakerMutedComposer,
} from './composer-conversation-fixtures';
import {
  undertoneAgentTalksComposer,
  undertoneQuietComposer,
  undertoneThinkingComposer,
  undertoneYouTalkComposer,
} from './composer-conversation-undertone-fixtures';

const meta = {
  title: 'Composer/Composer/Conversation',
  component: Composer,
  render: (args): React.JSX.Element => (
    <SessionColumn>
      <Composer {...composerProps(args)} />
    </SessionColumn>
  ),
  parameters: { previewPadding: false },
  args: {
    ...conversationReadyComposer,
    onDraftChange: action('edit draft'),
    onAttachImages: action('attach images'),
    onAttachFiles: action('attach files'),
    onSend: action('send prompt'),
  },
  // ComposerProps is declared in composer-types.ts, which react-docgen cannot follow (docs/agents/storybook.md, "Docgen"); the main Composer story holds the prop descriptions.
  argTypes: { conversation: { control: false } },
} satisfies Meta<typeof Composer>;

export default meta;

type Story = StoryObj<typeof meta>;

// Nothing written and no call: the voice button is the primary button.
export const ConversationReady: Story = { args: conversationReadyComposer };

// The call is connecting: End is already there with a ring turning inside it.
export const ConversationConnecting: Story = {
  args: conversationConnectingComposer,
};

// A connected call with an empty draft: mic, speaker and End.
export const Conversation: Story = { args: conversationComposer };

// The microphone is muted: its button reads red.
export const ConversationMicMuted: Story = {
  args: conversationMicMutedComposer,
};

// The speaker is muted: its button reads red.
export const ConversationSpeakerMuted: Story = {
  args: conversationSpeakerMutedComposer,
};

// Both muted: both buttons read red, and End keeps its look.
export const ConversationBothMuted: Story = {
  args: conversationBothMutedComposer,
};

// Text in the draft on a call: the primary button is Send.
export const ConversationWithDraft: Story = { args: conversationDraftComposer };

// The call runs in another Session: in the voice button's place, the same round button with a live dot.
export const ConversationInAnotherSession: Story = {
  args: callElsewhereComposer,
};

/*
 * A call in trouble keeps the Conversation band along the card's top edge, which says what is wrong. The band's own
 * states are in `Conversation/ConversationBand`.
 */
export const BandReconnecting: Story = { args: bandReconnectingComposer };

export const BandBlocked: Story = { args: bandBlockedComposer };

/*
 * The light under the Composer while a call runs here. It takes the band's place: who speaks reads from its colour
 * and its side, and how loudly from its strength. Each story holds one moment of sound.
 */
export const UndertoneYouTalk: Story = { args: undertoneYouTalkComposer };

export const UndertoneAgentTalks: Story = { args: undertoneAgentTalksComposer };

export const UndertoneThinking: Story = { args: undertoneThinkingComposer };

export const UndertoneQuiet: Story = { args: undertoneQuietComposer };
