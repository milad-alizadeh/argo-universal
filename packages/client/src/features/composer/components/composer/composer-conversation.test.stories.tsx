import { settleLayout } from '@repo/kit/mocks/story-layout';
import { Button } from '@repo/kit/primitives/actions/button';
import type * as React from 'react';
import { useState } from 'react';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { useSessionMutes } from '#features/conversation';
import { composerProps } from '../../../../../mocks/composer-mock';
import type { Story } from '../../../../../mocks/composer/composer-story-context.test.mocks';
import { meta as composerTestMeta } from '../../../../../mocks/composer/composer-story-context.test.mocks';
import { FakeConversationConnection } from '../../../../../mocks/conversation/fake-conversation-connection';
import { Composer } from './composer';
import { connectingRingId } from './composer-connecting-ring';
import {
  bandBlockedComposer,
  bandReconnectingComposer,
} from './composer-conversation-band-fixtures';
import { callPointerId } from './composer-conversation-pointer';
import {
  undertoneAgentTalksComposer,
  undertoneMutedComposer,
} from './composer-conversation-undertone-fixtures';
import { microphoneButtonId, speakerButtonId } from './composer-mute-buttons';
import { endButtonId, conversationButtonId } from './composer-primary-action';
import type { ComposerConversation } from './composer-types';

// The edge band's test id, as `ConversationBand` sets it.
const bandId = 'conversation-band';

// The light's test id, as the kit's `Undertone` sets it.
const lightId = 'undertone';

const meta = { ...composerTestMeta, title: 'Tests/Composer/Conversation' };

export default meta;

const noMutes = {
  microphone: false,
  speaker: false,
  onMicrophone: fn(),
  onSpeaker: fn(),
};

// What a story's slot asks for when pressed, read from its own args so no spy is shared between stories.
const startOf = (
  conversation: ComposerConversation | undefined,
): (() => void) | undefined =>
  conversation?.kind === 'start' ? conversation.onStart : undefined;

const endOf = (
  conversation: ComposerConversation | undefined,
): (() => void) | undefined =>
  conversation && 'onEnd' in conversation ? conversation.onEnd : undefined;

const openOf = (
  conversation: ComposerConversation | undefined,
): (() => void) | undefined =>
  conversation?.kind === 'elsewhere' ? conversation.onOpen : undefined;

// With nothing written and no call, the primary slot is the voice button, Send's circle with the five bars.
export const Idle: Story = {
  render: (args) => (
    <Composer {...composerProps({ ...args, sessionStarted: true })} />
  ),
  args: { conversation: { kind: 'start', onStart: fn() } },
  play: async ({ canvas, args }) => {
    await expect(
      canvas.queryByRole('button', { name: 'Send' }),
    ).not.toBeInTheDocument();
    await expect(canvas.queryByTestId(endButtonId)).not.toBeInTheDocument();
    await userEvent.click(canvas.getByTestId(conversationButtonId));
    await expect(startOf(args.conversation)).toHaveBeenCalledOnce();
  },
};

// The call is starting: End is already there with a ring turning inside it, and pressing it hangs up. Mute waits for the connection.
export const Connecting: Story = {
  render: (args) => (
    <Composer {...composerProps({ ...args, sessionStarted: true })} />
  ),
  args: { conversation: { kind: 'connecting', onEnd: fn() } },
  play: async ({ canvas, args }) => {
    await expect(
      canvas.queryByRole('button', { name: 'Send' }),
    ).not.toBeInTheDocument();
    await expect(canvas.getByTestId(connectingRingId)).toBeInTheDocument();
    await expect(
      canvas.queryByTestId(microphoneButtonId),
    ).not.toBeInTheDocument();
    await userEvent.click(canvas.getByTestId(endButtonId));
    await expect(endOf(args.conversation)).toHaveBeenCalledOnce();
  },
};

// Text in the draft makes the button Send, even on a call.
export const SendDuringConversation: Story = {
  render: (args) => (
    <Composer {...composerProps({ ...args, sessionStarted: true })} />
  ),
  args: {
    conversation: { kind: 'connected', onEnd: fn(), mutes: noMutes },
    draft: { text: 'A pasted stack trace.', attachments: [] },
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.queryByTestId(endButtonId)).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Send' }));
    await expect(args.onSend).toHaveBeenCalledWith(args.draft);
    await expect(endOf(args.conversation)).not.toHaveBeenCalled();
  },
};

// With an empty draft on a connected call, End is the primary button, beside both mutes.
export const EndWithEmptyDraft: Story = {
  render: (args) => (
    <Composer {...composerProps({ ...args, sessionStarted: true })} />
  ),
  args: { conversation: { kind: 'connected', onEnd: fn(), mutes: noMutes } },
  play: async ({ canvas, args }) => {
    await expect(
      canvas.queryByRole('button', { name: 'Send' }),
    ).not.toBeInTheDocument();
    await expect(canvas.getByTestId(microphoneButtonId)).toBeInTheDocument();
    await expect(canvas.getByTestId(speakerButtonId)).toBeInTheDocument();
    await userEvent.click(canvas.getByTestId(endButtonId));
    await expect(endOf(args.conversation)).toHaveBeenCalledOnce();
  },
};

// The two mutes drive the App's own connection and never end the call: the mic stops sending, the speaker's volume goes to zero.
const call = { connection: new FakeConversationConnection(), hungUp: fn() };

// Each story gets its own connection and its own End spy, so nothing leaks from one run into the next.
const freshCall = (): void => {
  call.connection = new FakeConversationConnection();
  call.hungUp = fn();
};

// A page of the call's Session, mounting the same hook the real page does: the mutes it draws are the connection's, and it writes none on mount.
function CallPage(): React.JSX.Element {
  const held = useSessionMutes(call.connection);

  return (
    <Composer
      {...composerProps({
        draft: { text: '', attachments: [] },
        onDraftChange: fn(),
        onAttachImages: fn(),
        onSend: fn(),
        sessionStarted: true,
        conversation: {
          kind: 'connected',
          onEnd: call.hungUp,
          mutes: {
            ...held.mutes,
            onMicrophone: () => held.setMicrophoneMuted(!held.mutes.microphone),
            onSpeaker: () => held.setSpeakerMuted(!held.mutes.speaker),
          },
        },
      })}
    />
  );
}

export const BothMutes: Story = {
  beforeEach: freshCall,
  render: () => <CallPage />,
  play: async ({ canvas }) => {
    const { connection } = call;
    await userEvent.click(
      canvas.getByRole('button', { name: 'Mute microphone' }),
    );
    await waitFor(() => expect(connection.mutes().microphone).toBe(true));
    await expect(connection.mutes().speaker).toBe(false);
    await userEvent.click(canvas.getByRole('button', { name: 'Mute speaker' }));
    await waitFor(() => expect(connection.mutes().speaker).toBe(true));
    await expect(call.hungUp).not.toHaveBeenCalled();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Unmute microphone' }),
    );
    await userEvent.click(
      canvas.getByRole('button', { name: 'Unmute speaker' }),
    );
    await waitFor(() =>
      expect(connection.mutes()).toEqual({ microphone: false, speaker: false }),
    );
  },
};

// Opening another Session mounts another page on the same connection: it asks the connection for nothing, so a mute stays.
function TwoPages(): React.JSX.Element {
  const [page, setPage] = useState(1);

  return (
    <>
      <Button label="Open another Session" onPress={() => setPage(2)} />
      <CallPage key={page} />
    </>
  );
}

export const MutesSurviveAnotherSession: Story = {
  beforeEach: freshCall,
  render: () => <TwoPages />,
  play: async ({ canvas }) => {
    const { connection } = call;
    await userEvent.click(
      canvas.getByRole('button', { name: 'Mute microphone' }),
    );
    await waitFor(() => expect(connection.mutes().microphone).toBe(true));
    await userEvent.click(
      canvas.getByRole('button', { name: 'Open another Session' }),
    );
    await expect(
      await canvas.findByRole('button', { name: 'Unmute microphone' }),
    ).toBeInTheDocument();
    await expect(connection.mutes().microphone).toBe(true);
    await expect(connection.asked).toEqual(['microphone:true']);
  },
};

// The call runs in another Session: the voice button's slot says where, and takes the person there.
export const PointerToTheConversation: Story = {
  render: (args) => (
    <Composer {...composerProps({ ...args, sessionStarted: true })} />
  ),
  args: {
    conversation: { kind: 'elsewhere', title: 'Fix the build', onOpen: fn() },
  },
  play: async ({ canvas, args }) => {
    await expect(
      canvas.queryByTestId(conversationButtonId),
    ).not.toBeInTheDocument();
    await expect(canvas.queryByTestId(endButtonId)).not.toBeInTheDocument();
    // A round icon button named for the call, not a pill with the words on it.
    await expect(canvas.queryByText('Call in Fix the build')).toBeNull();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Call in Fix the build' }),
    );
    await expect(openOf(args.conversation)).toHaveBeenCalledOnce();
  },
};

// Typing in another Session while a call runs elsewhere: Send works as in any Session, and the pointer steps aside.
export const SendBesideAConversationElsewhere: Story = {
  render: (args) => (
    <Composer {...composerProps({ ...args, sessionStarted: true })} />
  ),
  args: {
    conversation: { kind: 'elsewhere', title: 'Fix the build', onOpen: fn() },
    draft: { text: 'Check the logs.', attachments: [] },
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.queryByTestId(callPointerId)).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Send' }));
    await expect(args.onSend).toHaveBeenCalledWith(args.draft);
  },
};

// A call in trouble keeps the edge band inside the one card, above the text box, with the state and the timer at its right end.
export const BandOnACallInTrouble: Story = {
  render: (args) => (
    <Composer {...composerProps({ ...args, sessionStarted: true })} />
  ),
  args: bandReconnectingComposer,
  play: async ({ canvas }) => {
    const band = canvas.getByTestId(bandId);
    const field = canvas.getByRole('textbox', { name: 'Message' });

    await expect(band).toBeVisible();
    await expect(canvas.getByText('Reconnecting…')).toBeVisible();
    await expect(canvas.getByText('3:14')).toBeVisible();
    await expect(band.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      field.getBoundingClientRect().top + 1,
    );
    await expect(canvas.queryByTestId(lightId)).not.toBeInTheDocument();
  },
};

export const EdgeBandBlocked: Story = {
  render: (args) => (
    <Composer {...composerProps({ ...args, sessionStarted: true })} />
  ),
  args: bandBlockedComposer,
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Mic blocked')).toBeVisible();
    await expect(canvas.queryByText('Listening')).not.toBeInTheDocument();
  },
};

// On a call the light takes the band's place: no band, no timer, and the call's state is still said in words.
export const TheLightTakesTheBandsPlace: Story = {
  render: (args) => (
    <Composer {...composerProps({ ...args, sessionStarted: true })} />
  ),
  args: undertoneAgentTalksComposer,
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('img', { name: 'Talking' }),
    ).toBeInTheDocument();
    await expect(canvas.queryByTestId(bandId)).not.toBeInTheDocument();
    await expect(canvas.queryByText(/^\d+:\d\d$/)).not.toBeInTheDocument();
  },
};

// The light takes no touches and covers nothing: the person types and presses the Composer's buttons through the call.
export const TypingOverTheLight: Story = {
  render: (args) => (
    <Composer {...composerProps({ ...args, sessionStarted: true })} />
  ),
  args: undertoneAgentTalksComposer,
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('textbox', { name: 'Message' }));
    await userEvent.keyboard('Also run the stories');
    await waitFor(() =>
      expect(args.onDraftChange).toHaveBeenLastCalledWith({
        text: 'Also run the stories',
        attachments: [],
      }),
    );
    await expect(canvas.getByTestId(lightId)).toBeInTheDocument();
  },
};

// A muted microphone keeps the light, and says so.
export const TheLightSaysTheMicrophoneIsOff: Story = {
  render: (args) => (
    <Composer {...composerProps({ ...args, sessionStarted: true })} />
  ),
  args: undertoneMutedComposer,
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('img', { name: 'Mic off' }),
    ).toBeInTheDocument();
  },
};

// A phone keeps only the microphone's mute beside End; a wide window keeps both mutes.
const mutesAt = (width: number, speaker: boolean): Story => ({
  render: (args) => (
    <Composer {...composerProps({ ...args, sessionStarted: true })} />
  ),
  args: { conversation: { kind: 'connected', onEnd: fn(), mutes: noMutes } },
  play: async ({ canvas }) => {
    await settleLayout(width);
    await expect(
      await canvas.findByTestId(microphoneButtonId),
    ).toBeInTheDocument();
    await expect(canvas.getByTestId(endButtonId)).toBeInTheDocument();
    await waitFor(() =>
      expect(canvas.queryByTestId(speakerButtonId) !== null).toBe(speaker),
    );
  },
});

export const PhoneKeepsOnlyTheMicrophoneMute = mutesAt(390, false);

export const WideKeepsBothMutes = mutesAt(1280, true);
