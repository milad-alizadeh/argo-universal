import { sampleEachFrame } from '@repo/kit/mocks/sample-each-frame';
import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import type * as React from 'react';
import { makeMutable } from 'react-native-reanimated';
import { expect, waitFor } from 'storybook/test';
import {
  meta as sessionRowTestMeta,
  type Story,
} from '../../../../../mocks/session-row/session-row-story.test.mocks';
import {
  type SessionRowCall,
  SessionRowCallProvider,
} from './session-row-call';
import {
  connectingConversation,
  mutedConversation,
  silentSpeech,
  talkingIndicator,
  liveConversation,
} from './session-row-call-fixtures';
import { idleSession, pluginItemsSession } from './session-row-fixtures';

const meta = {
  ...sessionRowTestMeta,
  title: 'Tests/Sessions/SessionRow/Call',
  args: { ...sessionRowTestMeta.args, ...idleSession },
};

export default meta;

const onCall =
  (call: SessionRowCall) =>
  (Row: React.ComponentType): React.JSX.Element => (
    <SessionRowCallProvider value={call}>
      <Row />
    </SessionRowCallProvider>
  );

const callMarkId = 'session-call';

// A bar's box holds still; its caps and middle draw it, so its height is theirs.
const drawnHeight = (bar: HTMLElement): number => {
  const pieces = [...bar.children].map((piece) =>
    piece.getBoundingClientRect(),
  );

  return (
    Math.max(...pieces.map((piece) => piece.bottom)) -
    Math.min(...pieces.map((piece) => piece.top))
  );
};

const liveTime = '2:43';

const speech = silentSpeech();

const speechCall = {
  ...liveConversation,
  indicator: talkingIndicator(() => speech),
};

// Speech arriving from the Conversation grows the bars in the Session row.
export const LiveVoice: Story = {
  decorators: [onCall(speechCall)],
  play: async ({ canvas }) => {
    speech.output.fill(0);
    await settleLayout(layoutWidths.wide);
    const bars = canvas.getAllByTestId('conversation-band-bar');

    const tallestBar = (): number => Math.max(...bars.map(drawnHeight));

    await waitFor(() => expect(tallestBar()).toBeGreaterThan(0));
    const restingHeight = tallestBar();

    try {
      speech.output.fill(1);
      await waitFor(() => expect(tallestBar()).toBeGreaterThan(restingHeight));
    } finally {
      speech.output.fill(0);
    }
  },
};

const coveredSpeech = silentSpeech();

// The Session screen over the Sessions list sets this false, as it does for the running logos.
const listMotion = makeMutable(false);

const coveredCall = {
  ...liveConversation,
  indicator: talkingIndicator(() => coveredSpeech, listMotion),
};

// Without the hold, speaking bars take a new height on nearly every one of these frames.
const heldFrames = 20;

/*
 * While the list is covered the bars hold still, whatever the Conversation says: no frame steps them, so no frame
 * lays them out again. They move again once the list shows.
 */
export const CoveredListHoldsTheBars: Story = {
  decorators: [onCall(coveredCall)],
  play: async ({ canvas }) => {
    listMotion.set(false);
    coveredSpeech.output.fill(0);
    await settleLayout(layoutWidths.wide);
    const bars = canvas.getAllByTestId('conversation-band-bar');

    const tallestBar = (): number => Math.max(...bars.map(drawnHeight));

    const resting = tallestBar();

    try {
      const heights = await sampleEachFrame(
        () => coveredSpeech.output.fill(1),
        tallestBar,
        heldFrames,
      );

      await expect(new Set(heights)).toEqual(new Set([resting]));

      listMotion.set(true);
      await waitFor(() => expect(tallestBar()).toBeGreaterThan(resting));
    } finally {
      coveredSpeech.output.fill(0);
      listMotion.set(false);
    }
  },
};

// A live call shows its timer beneath the title and its waveform in the status slot.
export const LiveCall: Story = {
  decorators: [onCall(liveConversation)],
  play: async ({ canvas }) => {
    await settleLayout(layoutWidths.wide);
    const timer = canvas.getByText(liveTime);
    const title = canvas.getByText(idleSession.session.title);
    const mark = canvas.getByTestId(callMarkId);

    await expect(timer).toBeVisible();
    await expect(mark).toBeVisible();
    await expect(mark).not.toContainElement(timer);
    await expect(timer.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      title.getBoundingClientRect().bottom,
    );
    await expect(
      canvas.getByRole('button', { name: /, in a Conversation$/ }),
    ).toBeVisible();
  },
};

export const TimerKeepsOneLineOnPhone: Story = {
  args: {
    ...pluginItemsSession,
    session: {
      ...idleSession.session,
      remoteServerName: 'Milad’s MacBook Pro',
    },
  },
  decorators: [onCall(liveConversation)],
  play: async ({ canvas }) => {
    await settleLayout(layoutWidths.phone);
    const timer = canvas.getByText(liveTime);
    const style = getComputedStyle(timer);
    const lineHeight = Number.parseFloat(style.lineHeight);
    const text = timer.ownerDocument.createRange();

    text.selectNodeContents(timer);

    await expect(style.fontVariantNumeric).toContain('tabular-nums');
    await expect(Number.parseFloat(style.minWidth)).toBeGreaterThan(0);
    await expect(timer.getBoundingClientRect().height).toBeLessThanOrEqual(
      lineHeight,
    );
    await expect(text.getBoundingClientRect().width).toBeLessThanOrEqual(
      timer.getBoundingClientRect().width,
    );
  },
};

// Muted, the time gives way to "Muted", and the name says the mic is muted.
export const MutedCall: Story = {
  decorators: [onCall(mutedConversation)],
  play: async ({ canvas }) => {
    await settleLayout(layoutWidths.wide);
    await expect(canvas.getByText('Muted')).toBeVisible();
    await expect(canvas.queryByText(liveTime)).toBeNull();
    await expect(
      canvas.getByRole('button', { name: /, in a Conversation, mic muted$/ }),
    ).toBeVisible();
  },
};

// A call still connecting is marked without a time, never a clock stuck at 0:00.
export const ConnectingCall: Story = {
  decorators: [onCall(connectingConversation)],
  play: async ({ canvas }) => {
    await settleLayout(layoutWidths.wide);
    await expect(canvas.getByTestId(callMarkId)).toBeVisible();
    await expect(canvas.queryByText('0:00')).toBeNull();
  },
};

// A call attached to another Session leaves this row as it was.
export const CallElsewhere: Story = {
  decorators: [onCall({ ...liveConversation, sessionId: 'another-session' })],
  play: async ({ canvas }) => {
    await settleLayout(layoutWidths.wide);
    await expect(canvas.queryByTestId(callMarkId)).toBeNull();
    await expect(
      canvas.queryByRole('button', { name: /Conversation/ }),
    ).toBeNull();
  },
};
