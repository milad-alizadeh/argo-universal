import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { action } from 'storybook/actions';
import { SessionLayout } from '#lib/product/session-layout';
import { composerProps } from '../../../../../mocks/composer-mock';
import { Composer } from './composer';
import {
  edgeConnectingComposer,
  edgeListeningComposer,
  edgeMutedComposer,
} from './composer-conversation-edge-fixtures';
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
import { conversationIsOpenHere } from './composer-edge';

const meta = {
  title: 'Composer/Composer/Conversation',
  component: Composer,
  render: (args): React.JSX.Element => {
    const props = composerProps(args);

    return (
      <SessionLayout
        header={null}
        feed={null}
        composer={<Composer {...props} />}
        conversation={
          conversationIsOpenHere(props.conversation)
            ? props.conversation
            : undefined
        }
      />
    );
  },
  parameters: { screenPreview: true },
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

// The Conversation status sits at the card's top edge, with the timer once connected.
export const StatusConnecting: Story = { args: edgeConnectingComposer };

export const StatusListening: Story = { args: edgeListeningComposer };

export const StatusMuted: Story = { args: edgeMutedComposer };
