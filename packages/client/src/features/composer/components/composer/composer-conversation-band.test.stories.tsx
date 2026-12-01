import { settleLayout, type LayoutName } from '@repo/kit/mocks/story-layout';
import { expect } from 'storybook/test';
import { composerProps } from '../../../../../mocks/composer-mock';
import type { Story } from '../../../../../mocks/composer/composer-story-context.test.mocks';
import { meta as composerTestMeta } from '../../../../../mocks/composer/composer-story-context.test.mocks';
import { Composer } from './composer';
import {
  bandBlockedComposer,
  bandReconnectingComposer,
} from './composer-conversation-band-fixtures';
import {
  undertoneAgentTalksComposer,
  undertoneMutedComposer,
  undertoneQuietComposer,
  undertoneThinkingComposer,
} from './composer-conversation-undertone-fixtures';

const meta = { ...composerTestMeta, title: 'Tests/Composer/Conversation/Band' };

export default meta;

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas'];

const onCall = (
  layout: Extract<LayoutName, 'wide' | 'phone'>,
  play: (canvas: Canvas) => Promise<void>,
  args: NonNullable<Story['args']> = bandReconnectingComposer,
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

// A call in trouble keeps the band, and its timer stays inside it at every width.
const bandEdges = (layout: 'wide' | 'phone'): Story =>
  onCall(layout, async (canvas) => {
    const band = canvas
      .getByTestId('conversation-band')
      .getBoundingClientRect();

    const timer = canvas.getByText('3:14').getBoundingClientRect();

    await expect(timer.bottom).toBeLessThanOrEqual(band.bottom);
    await expect(timer.top).toBeGreaterThanOrEqual(band.top);
  });

export const BandEdgesWide = bandEdges('wide');

export const BandEdgesPhone = bandEdges('phone');

// A phone says the call's state once, as the name of the band or of the light, and never as text in the field.
const phoneState = (args: NonNullable<Story['args']>, name: string): Story =>
  onCall(
    'phone',
    async (canvas) => {
      await expect(
        await canvas.findByRole('img', { name }),
      ).toBeInTheDocument();
      await expect(canvas.queryByText(name)).not.toBeInTheDocument();
      await expect(canvas.queryByPlaceholderText(name)).not.toBeInTheDocument();
    },
    args,
  );

export const PhoneListening = phoneState(undertoneQuietComposer, 'Listening');

export const PhoneTalking = phoneState(undertoneAgentTalksComposer, 'Talking');

export const PhoneThinking = phoneState(undertoneThinkingComposer, 'Thinking');

export const PhoneMuted = phoneState(undertoneMutedComposer, 'Mic off');

export const PhoneReconnecting = phoneState(
  bandReconnectingComposer,
  'Reconnecting…',
);

export const PhoneBlocked = phoneState(bandBlockedComposer, 'Mic blocked');
