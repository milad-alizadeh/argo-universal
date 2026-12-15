import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { useState } from 'react';
import { action } from 'storybook/actions';
import { fn } from 'storybook/test';
import { ChangesEntry } from '#features/changes';
import { SessionLayout } from '#lib/product/session-layout';
import { composerProps } from '../../../../../mocks/composer-mock';
import { queuedPrompts } from '../prompt-queue/prompt-queue-fixtures';
import { useQueueExample } from '../prompt-queue/queue-example.mocks';
import { Composer } from './composer';
import {
  edgeConnectingComposer,
  edgeConnectedComposer,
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
  conversationChangesSummary,
  conversationWithoutPlanComposer,
} from './composer-conversation-fixtures';
import { conversationIsOpenHere } from './composer-edge';
import { ConversationComposerPreview } from './composer-surface';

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
  // On a phone the Session draws under the home indicator, so native Storybook keeps no safe area round it: the glow runs to the screen's bottom edge, as in the App.
  parameters: { screenPreview: true, noSafeArea: true },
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

// The call is connecting: End is already there.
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

// The browser toolbar caption shows the timer once the Conversation connects.
export const StatusConnecting: Story = { args: edgeConnectingComposer };

export const StatusConnected: Story = { args: edgeConnectedComposer };

export const StatusMuted: Story = { args: edgeMutedComposer };

type PhonePlatform = 'ios' | 'android';

function PhoneConversationPreview({
  platform,
  ...args
}: React.ComponentProps<typeof Composer> & {
  platform: PhonePlatform;
}): React.JSX.Element {
  const [draft, setDraft] = useState(args.draft);

  return (
    <ConversationComposerPreview value={platform}>
      {meta.render({
        ...args,
        draft,
        onDraftChange: setDraft,
        onSend: (sent) => {
          args.onSend(sent);
          setDraft({ text: '', attachments: [] });
        },
      })}
    </ConversationComposerPreview>
  );
}

function phoneConversation(
  platform: PhonePlatform,
  args: Story['args'],
): Story {
  return {
    args,
    render: (props) => (
      <PhoneConversationPreview
        key={props.draft.text}
        {...props}
        platform={platform}
      />
    ),
  };
}

// No call: the voice button sits in the field, where Send comes once the person types.
export const IosConversationReady = phoneConversation(
  'ios',
  conversationReadyComposer,
);

// The call is connecting: the field shows it is working until the microphone comes out beside End.
export const IosConversationConnecting = phoneConversation(
  'ios',
  conversationConnectingComposer,
);

function IosTrayPreview(
  args: React.ComponentProps<typeof Composer>,
): React.JSX.Element {
  const queue = useQueueExample({
    ...queuedPrompts,
    command: fn(async () => {}),
  });

  return (
    <ConversationComposerPreview value="ios">
      {meta.render({
        ...args,
        promptQueue: queue,
        screenShare: { sharing: true, active: true, onStop: fn() },
      })}
    </ConversationComposerPreview>
  );
}

// The phone's top tray: the pills, the Queued Prompts and a callout in one tray above the field.
export const IosConversationTray: Story = {
  args: conversationReadyComposer,
  render: (props) => <IosTrayPreview {...props} />,
};

export const IosConversationIdle = phoneConversation(
  'ios',
  conversationComposer,
);

// A connected call over a Checkout that has changes: Todos and Changes share the Composer's foot.
export const IosConversationChanges = phoneConversation('ios', {
  ...conversationComposer,
  changes: (place) => (
    <ChangesEntry
      summary={conversationChangesSummary}
      place={place}
      onPress={fn()}
    />
  ),
});

// The Checkout has changes but the Agent has no Todos: Changes is all the tray holds.
export const IosConversationChangesOnly = phoneConversation('ios', {
  ...conversationWithoutPlanComposer,
  changes: (place) => (
    <ChangesEntry
      summary={conversationChangesSummary}
      place={place}
      onPress={fn()}
    />
  ),
});

export const IosConversationTyping = phoneConversation(
  'ios',
  conversationDraftComposer,
);

export const IosConversationMuted = phoneConversation(
  'ios',
  conversationMicMutedComposer,
);

export const AndroidConversationReady = phoneConversation(
  'android',
  conversationReadyComposer,
);

export const AndroidConversationIdle = phoneConversation(
  'android',
  conversationComposer,
);

export const AndroidConversationTyping = phoneConversation(
  'android',
  conversationDraftComposer,
);

export const AndroidConversationMuted = phoneConversation(
  'android',
  conversationMicMutedComposer,
);
