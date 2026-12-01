/// <reference types="@vitest/browser-playwright" />
import { reduceMotion } from '@repo/kit/mocks/reduced-motion';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { expect, userEvent, waitFor } from 'storybook/test';
import {
  rehearsedConnectMilliseconds,
  ConversationRehearsal,
} from './session-detail-view-conversation-rehearsal.mocks';
import { conversationSession } from './session-detail-view-conversation.mocks';
import { FramedSessionPreview } from './session-detail-view-framed.mocks';
import { longSession } from './session-detail-view.mocks';

const meta = {
  title: 'Tests/Screens/Sessions/Session/Conversation',
  parameters: { screenPreview: true },
  render: (): React.JSX.Element => (
    <FramedSessionPreview
      state="open"
      {...conversationSession}
      feed={longSession.feed}
    />
  ),
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const composerColumnId = 'composer-column';

const bandId = 'conversation-band';

const lightId = 'undertone';

// The light lies under the Composer for the length of the call, says its state in words, and draws no band and no timer.
export const TheLightStaysWithTheComposer: Story = {
  play: async ({ canvas }) => {
    await settleLayout(1440);
    const light = await canvas.findByRole('img', { name: 'Listening' });
    const column = canvas.getByTestId(composerColumnId);

    await expect(column).toContainElement(light);
    await expect(canvas.queryByTestId(bandId)).not.toBeInTheDocument();
    await expect(canvas.queryByText(/^\d+:\d\d$/)).not.toBeInTheDocument();
  },
};

// The Composer on the call invites typing as well as talking.
export const FieldInvitesTyping: Story = {
  play: async ({ canvas }) => {
    await settleLayout(1440);
    await expect(
      await canvas.findByText('Type, or keep talking'),
    ).toBeInTheDocument();
  },
};

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas'];

const settled = { timeout: rehearsedConnectMilliseconds + 2000 };

// The voice button starts the call: the field says it is connecting, the light arrives with the mutes once it connects, and End takes all of it away again.
async function startAndEnd(canvas: Canvas): Promise<void> {
  await settleLayout(1440);
  await expect(canvas.queryByTestId(lightId)).not.toBeInTheDocument();
  await userEvent.click(
    await canvas.findByRole('button', { name: 'Start Conversation' }),
  );
  await canvas.findByText('Connecting…');
  await canvas.findByRole('img', { name: 'Listening' }, settled);

  const microphone = await canvas.findByRole('button', {
    name: 'Mute microphone',
  });

  await waitFor(() => expect(microphone).toBeVisible());
  await userEvent.click(canvas.getByRole('button', { name: 'End' }));
  await waitFor(() =>
    expect(canvas.queryByTestId(lightId)).not.toBeInTheDocument(),
  );
  await waitFor(() =>
    expect(
      canvas.queryByRole('button', { name: 'Mute microphone' }),
    ).not.toBeInTheDocument(),
  );
  await expect(
    canvas.getByRole('button', { name: 'Start Conversation' }),
  ).toBeInTheDocument();
}

export const TheLightComesAndGoesWithTheConversation: Story = {
  render: (): React.JSX.Element => <ConversationRehearsal />,
  play: ({ canvas }) => startAndEnd(canvas),
};

// Under reduced motion the light holds steady and the mutes only fade, and both still arrive and leave.
export const TheLightComesAndGoesWithReducedMotion: Story = {
  render: (): React.JSX.Element => <ConversationRehearsal />,
  beforeEach: reduceMotion,
  play: ({ canvas }) => startAndEnd(canvas),
};
