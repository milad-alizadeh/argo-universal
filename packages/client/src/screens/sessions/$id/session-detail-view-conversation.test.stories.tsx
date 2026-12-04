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

const edgeId = 'conversation-edge';

// The caption stays with the Composer while the call runs.
export const StatusStaysInTheComposer: Story = {
  play: async ({ canvas }) => {
    await settleLayout(1440);
    const edge = await canvas.findByRole('group', { name: '4:12' });
    const column = canvas.getByTestId(composerColumnId);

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
  await canvas.findByRole('group', { name: 'Connecting…' });
  await canvas.findByRole('group', { name: /^\d+:\d\d$/ }, settled);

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

// The caption and mute controls still arrive and leave with reduced motion.
export const StatusComesAndGoesWithReducedMotion: Story = {
  render: (): React.JSX.Element => <ConversationRehearsal />,
  beforeEach: reduceMotion,
  play: ({ canvas }) => startAndEnd(canvas),
};
