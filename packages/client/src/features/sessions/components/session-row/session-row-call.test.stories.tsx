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
import {
  idleSession,
  needsInputSession,
  pluginItemsSession,
} from './session-row-fixtures';
import { SidebarRowsProvider } from './session-row-sidebar';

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

const statusId = 'session-status';

const phoneRows = (Row: React.ComponentType): React.JSX.Element => (
  <SidebarRowsProvider value={false}>
    <Row />
  </SidebarRowsProvider>
);

const box = (element: Element): DOMRect => element.getBoundingClientRect();

// The drawn glyphs, so a clock's reserved width does not count as its start.
const glyphStart = (element: HTMLElement): number => {
  const range = element.ownerDocument.createRange();

  range.selectNodeContents(element);

  return range.getBoundingClientRect().left;
};

const glyphEnd = (element: HTMLElement): number => {
  const range = element.ownerDocument.createRange();

  range.selectNodeContents(element);

  return range.getBoundingClientRect().right;
};

// The words start where the title starts, within a pixel of rounding.
async function expectAlignedWithTitle(
  words: HTMLElement,
  title: HTMLElement,
): Promise<void> {
  // Glyph ink sits inside the box by a font's side bearing; a centred clock sits much further in.
  await expect(
    Math.abs(glyphStart(words) - glyphStart(title)),
  ).toBeLessThanOrEqual(2);
}

// The mark follows the words, on the line under the title.
async function expectMarkBeside(
  mark: HTMLElement,
  words: HTMLElement,
  title: HTMLElement,
): Promise<void> {
  await expect(box(mark).left).toBeGreaterThanOrEqual(glyphEnd(words) - 1);
  await expect(box(mark).top).toBeGreaterThanOrEqual(box(title).bottom - 1);
}

// The row's own end stays on the title line, to the right of the title, past the call.
async function expectEndOnTitleLine(
  end: HTMLElement,
  title: HTMLElement,
  mark: HTMLElement,
): Promise<void> {
  const endBox = box(end);
  const titleBox = box(title);
  const middle = endBox.top + endBox.height / 2;

  await expect(endBox.left).toBeGreaterThan(titleBox.right);
  await expect(middle).toBeGreaterThanOrEqual(titleBox.top);
  await expect(middle).toBeLessThanOrEqual(titleBox.bottom);
  await expect(box(mark).right).toBeLessThan(endBox.left);
}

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

const idleAge = idleSession.age ?? '';

/*
 * A live call puts its timer on the title's edge, its waveform beside the timer, and leaves the
 * row's time where it was.
 */
function liveCallAt(phone: boolean): Story {
  return {
    decorators: phone
      ? [onCall(liveConversation), phoneRows]
      : [onCall(liveConversation)],
    play: async ({ canvas }) => {
      await settleLayout(phone ? layoutWidths.phone : layoutWidths.wide);
      const timer = canvas.getByText(liveTime);
      const title = canvas.getByText(idleSession.session.title);
      const mark = canvas.getByTestId(callMarkId);
      const age = canvas.getByText(idleAge);

      await expect(timer).toBeVisible();
      await expect(mark).toBeVisible();
      await expect(mark).not.toContainElement(timer);
      await expectAlignedWithTitle(timer, title);
      await expectMarkBeside(mark, timer, title);
      await expectEndOnTitleLine(age, title, mark);
      await expect(
        canvas.getByRole('button', { name: /, in a Conversation$/ }),
      ).toBeVisible();
    },
  };
}

export const LiveCall: Story = liveCallAt(false);

export const LiveCallOnPhone: Story = liveCallAt(true);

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

const answeredCall = {
  ...liveConversation,
  sessionId: needsInputSession.session.sessionId,
} satisfies SessionRowCall;

const answeredAge = needsInputSession.age ?? '';

// Waiting on you, a call keeps the pie and the time on the title line. The waveform stays under the title.
function answeredCallAt(phone: boolean): Story {
  return {
    args: needsInputSession,
    decorators: phone
      ? [onCall(answeredCall), phoneRows]
      : [onCall(answeredCall)],
    play: async ({ canvas }) => {
      await settleLayout(phone ? layoutWidths.phone : layoutWidths.wide);
      const title = canvas.getByText(needsInputSession.session.title);
      const mark = canvas.getByTestId(callMarkId);
      const timer = canvas.getByText(liveTime);

      await expectAlignedWithTitle(timer, title);
      await expectMarkBeside(mark, timer, title);
      await expectEndOnTitleLine(canvas.getByText(answeredAge), title, mark);
      await expectEndOnTitleLine(canvas.getByTestId(statusId), title, mark);
    },
  };
}

export const AnsweredCallKeepsTheRowEnd: Story = answeredCallAt(false);

export const AnsweredCallKeepsTheRowEndOnPhone: Story = answeredCallAt(true);

// Muted, the time gives way to "Muted", the mic sits beside that word, and the name says the mic is muted.
export const MutedCall: Story = {
  decorators: [onCall(mutedConversation)],
  play: async ({ canvas }) => {
    await settleLayout(layoutWidths.wide);
    const muted = canvas.getByText('Muted');
    const title = canvas.getByText(idleSession.session.title);
    const mark = canvas.getByTestId(callMarkId);

    await expect(muted).toBeVisible();
    await expect(canvas.queryByText(liveTime)).toBeNull();
    await expectAlignedWithTitle(muted, title);
    await expectMarkBeside(mark, muted, title);
    await expectEndOnTitleLine(canvas.getByText(idleAge), title, mark);
    await expect(
      canvas.getByRole('button', { name: /, in a Conversation, mic muted$/ }),
    ).toBeVisible();
  },
};

/*
 * A call still connecting is marked under the title without a time, never a clock stuck at
 * 0:00, and the row keeps its time.
 */
export const ConnectingCall: Story = {
  decorators: [onCall(connectingConversation)],
  play: async ({ canvas }) => {
    await settleLayout(layoutWidths.wide);
    const title = canvas.getByText(idleSession.session.title);
    const mark = canvas.getByTestId(callMarkId);

    await expect(mark).toBeVisible();
    await expect(canvas.queryByText('0:00')).toBeNull();
    await expect(box(mark).top).toBeGreaterThanOrEqual(box(title).bottom - 1);
    await expect(
      Math.abs(box(mark).left - glyphStart(title)),
    ).toBeLessThanOrEqual(2);
    await expectEndOnTitleLine(canvas.getByText(idleAge), title, mark);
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
