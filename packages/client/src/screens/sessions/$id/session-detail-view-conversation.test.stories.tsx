/// <reference types="@vitest/browser-playwright" />
import { reduceMotion } from '@repo/kit/mocks/reduced-motion';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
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

const edgeId = 'conversation-edge';

// The status runs along the Composer's top edge for the length of the call, and the Feed scrolls above it.
export const StatusStaysInTheComposer: Story = {
  play: async ({ canvas }) => {
    await settleLayout(1440);
    const edge = await canvas.findByTestId(edgeId);
    const column = canvas.getByTestId(composerColumnId);

    await expect(canvas.getByText('Listening')).toBeInTheDocument();
    await expect(canvas.getByText('4:12')).toBeInTheDocument();
    await expect(column).toContainElement(edge);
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

// The voice button starts the call: the status opens while it connects, the call connects with its mutes, and End takes all of it away again.
async function startAndEnd(canvas: Canvas): Promise<void> {
  await settleLayout(1440);
  await expect(canvas.queryByTestId(edgeId)).not.toBeInTheDocument();
  await userEvent.click(
    await canvas.findByRole('button', { name: 'Start Conversation' }),
  );
  const edge = within(await canvas.findByTestId(edgeId));

  await edge.findByText('Connecting…');
  await edge.findByText('Listening', undefined, settled);

  const microphone = await canvas.findByRole('button', {
    name: 'Mute microphone',
  });

  await waitFor(() => expect(microphone).toBeVisible());
  await userEvent.click(canvas.getByRole('button', { name: 'End' }));
  await waitFor(() =>
    expect(canvas.queryByTestId(edgeId)).not.toBeInTheDocument(),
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

export const StatusComesAndGoesWithTheConversation: Story = {
  render: (): React.JSX.Element => <ConversationRehearsal />,
  play: ({ canvas }) => startAndEnd(canvas),
};

// Under reduced motion the status and the mutes only fade, and still arrive and leave.
export const StatusComesAndGoesWithReducedMotion: Story = {
  render: (): React.JSX.Element => <ConversationRehearsal />,
  beforeEach: reduceMotion,
  play: ({ canvas }) => startAndEnd(canvas),
};
