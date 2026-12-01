import { settleLayout } from '@repo/kit/mocks/story-layout';
import { expect } from 'storybook/test';
import { composerProps } from '../../../../../mocks/composer-mock';
import type { Story } from '../../../../../mocks/composer/composer-story-context.test.mocks';
import { meta as composerTestMeta } from '../../../../../mocks/composer/composer-story-context.test.mocks';
import { Composer } from './composer';
import {
  rimListeningComposer,
  rimQuietComposer,
  rimReconnectingComposer,
} from './composer-conversation-rim-fixtures';
import { microphoneButtonId } from './composer-mute-buttons';

const meta = { ...composerTestMeta, title: 'Tests/Composer/Conversation/Rim' };

export default meta;

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas'];

const onPhoneCall = (
  args: NonNullable<Story['args']>,
  play: (canvas: Canvas) => Promise<void>,
): Story => ({
  render: (story) => (
    <Composer {...composerProps({ ...story, sessionStarted: true })} />
  ),
  args,
  play: async ({ canvas }) => {
    await settleLayout('phone');
    await play(canvas);
  },
});

// A phone's call has no band: the light is the call, named for what it shows.
export const TheLightReplacesTheBand: Story = onPhoneCall(
  rimListeningComposer,
  async (canvas) => {
    await expect(canvas.queryByTestId('conversation-band')).toBeNull();
    await expect(canvas.getByRole('img', { name: 'Listening' })).toBeVisible();
  },
);

// The timer sits in the button row, before the microphone's button.
export const TheTimerSitsBesideTheMicrophone: Story = onPhoneCall(
  rimListeningComposer,
  async (canvas) => {
    const timer = canvas.getByText('1:20').getBoundingClientRect();

    const microphone = canvas
      .getByTestId(microphoneButtonId)
      .getBoundingClientRect();

    await expect(timer.right).toBeLessThanOrEqual(microphone.left);
    await expect(timer.bottom).toBeGreaterThan(microphone.top);
    await expect(timer.top).toBeLessThan(microphone.bottom);
  },
);

// A light that travels says its state by moving, so no word is written; the timer still counts while nobody speaks.
export const AQuietCallKeepsItsTimer: Story = onPhoneCall(
  rimQuietComposer,
  async (canvas) => {
    const clock = canvas.getByTestId('conversation-clock');

    await expect(clock).toHaveTextContent('1:31');
    await expect(clock).not.toHaveTextContent('Thinking');
  },
);

// A light that holds still cannot say its state by moving, so the state is written beside the timer.
export const TroubleIsWrittenOut: Story = onPhoneCall(
  rimReconnectingComposer,
  async (canvas) => {
    const clock = canvas.getByTestId('conversation-clock');

    await expect(clock).toHaveTextContent('Reconnecting…');
    await expect(clock).toHaveTextContent('1:40');
  },
);
