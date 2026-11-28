import { settleLayout, type LayoutName } from '@repo/kit/mocks/story-layout';
import { expect } from 'storybook/test';
import { composerProps } from '../../../../../mocks/composer-mock';
import type { Story } from '../../../../../mocks/composer/composer-story-context.test.mocks';
import { meta as composerTestMeta } from '../../../../../mocks/composer/composer-story-context.test.mocks';
import { Composer } from './composer';
import {
  bandBlockedComposer,
  bandConnectingComposer,
  bandListeningComposer,
  bandMutedComposer,
  bandReconnectingComposer,
  bandTalkingComposer,
  bandThinkingComposer,
} from './composer-conversation-band-fixtures';

const meta = { ...composerTestMeta, title: 'Tests/Composer/Conversation/Band' };

export default meta;

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas'];

const onCall = (
  layout: Extract<LayoutName, 'wide' | 'phone'>,
  play: (canvas: Canvas) => Promise<void>,
  args: NonNullable<Story['args']> = bandTalkingComposer,
): Story => ({
  render: (args) => (
    <Composer {...composerProps({ ...args, sessionStarted: true })} />
  ),
  args,
  play: async ({ canvas }) => {
    await settleLayout(layout);
    await play(canvas);
  },
});

// The timer stays inside the band at every width.
const bandEdges = (layout: 'wide' | 'phone'): Story =>
  onCall(layout, async (canvas) => {
    const band = canvas
      .getByTestId('conversation-band')
      .getBoundingClientRect();

    const timer = canvas.getByText('2:51').getBoundingClientRect();

    await expect(timer.bottom).toBeLessThanOrEqual(band.bottom);
    await expect(timer.top).toBeGreaterThanOrEqual(band.top);
  });

export const BandEdgesWide = bandEdges('wide');

export const BandEdgesPhone = bandEdges('phone');

const phoneState = (args: NonNullable<Story['args']>, name: string): Story =>
  onCall(
    'phone',
    async (canvas) => {
      await expect(await canvas.findByRole('img', { name })).toBeVisible();
      await expect(canvas.queryByText(name)).not.toBeInTheDocument();
      await expect(canvas.queryByPlaceholderText(name)).not.toBeInTheDocument();
    },
    args,
  );

export const PhoneConnecting = phoneState(
  bandConnectingComposer,
  'Connecting…',
);

export const PhoneListening = phoneState(bandListeningComposer, 'Listening');

export const PhoneTalking = phoneState(bandTalkingComposer, 'Talking');

export const PhoneThinking = phoneState(bandThinkingComposer, 'Thinking');

export const PhoneMuted = phoneState(bandMutedComposer, 'Mic off');

export const PhoneReconnecting = phoneState(
  bandReconnectingComposer,
  'Reconnecting…',
);

export const PhoneBlocked = phoneState(bandBlockedComposer, 'Mic blocked');
