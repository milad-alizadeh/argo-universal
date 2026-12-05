import { eachLayout, settleLayout } from '@repo/kit/mocks/story-layout';
import { Button } from '@repo/kit/primitives/actions/button';
import { RetainedPageVisibility } from '@repo/kit/use-shown-page';
import { recordedDeepFeed } from '@repo/mocks/app';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { useState } from 'react';
import { View } from 'react-native';
import { expect, waitFor, within } from 'storybook/test';
import { Feed } from './feed';
import {
  afterTwoFrames,
  driftWhileUntouched,
  earlierFeedLoadingLabel,
  feedScrollId,
  fullyInViewport,
  markMiddleOfView,
  markSettledMiddleOfView,
  scrollAwayFromEnd,
  scrollAwayWait,
  scrolledToEnd,
  scrollToTop,
  scrollUp,
} from './feed-reader.mocks';
import {
  arrivingMessage,
  arrivingRow,
  longRows,
  olderPromptRows,
  oldestMessage,
} from './feed.mocks';
import {
  feedArgs,
  PagedFeed,
  sendOlderPage,
  sendRow,
} from './paged-feed.mocks';

const meta = {
  title: 'Tests/Feed',
  component: Feed,
  parameters: { screenPreview: true },
  args: feedArgs,
} satisfies Meta<typeof Feed>;

export default meta;

type Story = StoryObj<typeof meta>;

export const LoadingEarlier: Story = {
  args: { loadingOlder: true },
  play: async ({ canvas }) => {
    const scroll = await canvas.findByTestId(feedScrollId);
    await eachLayout(async () => {
      await scrollToTop(scroll);

      const indicator = await canvas.findByRole('progressbar', {
        name: earlierFeedLoadingLabel,
      });

      await waitFor(() => expect(fullyInViewport(indicator)).toBe(true));
    });
  },
};

export const PagesOlderRows: Story = {
  render: (args) => <PagedFeed {...args} rows={longRows} />,
  play: async ({ canvas }) => {
    const scroll = await canvas.findByTestId(feedScrollId);
    const feed = within(scroll);
    await expect(feed.queryAllByText(oldestMessage)).toHaveLength(0);
    // Reads back a screen at a time, as a reader does, until the oldest page has loaded and drawn.
    await waitFor(async () => {
      scrollUp(scroll, scroll.clientHeight);
      await expect(feed.queryAllByText(oldestMessage).length).toBeGreaterThan(
        0,
      );
    }, scrollAwayWait);
  },
};

async function expectDrawnRows(scroll: HTMLElement): Promise<void> {
  const viewport = scroll.getBoundingClientRect();

  const rows = within(scroll)
    .queryAllByTestId('feed-column')
    .map((row) => row.getBoundingClientRect())
    .filter(
      (row) =>
        row.height > 0 &&
        row.top < viewport.bottom &&
        row.bottom > viewport.top,
    )
    .sort((a, b) => a.top - b.top);

  await expect(rows.length).toBeGreaterThan(0);
  await expect(
    rows.every(
      (row, index) => (rows[index - 1]?.bottom ?? row.top) - row.top < 1,
    ),
  ).toBe(true);
}

export const KeepsRowsDrawnDuringFastReversals: Story = {
  render: (args) => (
    <PagedFeed {...args} rows={longRows} pageLength={longRows.length} />
  ),
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const scroll = await canvas.findByTestId(feedScrollId);
    await waitFor(() => expect(scrolledToEnd(scroll)).toBe(true));

    let highestOffset = scroll.scrollTop;
    let lowestOffset = scroll.scrollTop;
    let movedDown = false;

    for (const fraction of [0.8, 0.2, 0.65, 0.3, 0.9, 0.4, 1]) {
      const start = scroll.scrollTop;

      scroll.scrollTo({
        top: scroll.scrollHeight * fraction,
        behavior: 'smooth',
      });

      // Sample each reversal, including frames before the scroll finishes.
      for (let sample = 0; sample < 16; sample += 1) {
        await afterTwoFrames();
        await expectDrawnRows(scroll);

        highestOffset = Math.max(highestOffset, scroll.scrollTop);
        lowestOffset = Math.min(lowestOffset, scroll.scrollTop);
        movedDown ||= scroll.scrollTop - start > scroll.clientHeight;
      }
    }

    await expect(highestOffset - lowestOffset).toBeGreaterThan(
      scroll.clientHeight,
    );
    await expect(movedDown).toBe(true);
  },
};

export const KeepsPlaceWhenOlderRowsLoad: Story = {
  render: (args) => <PagedFeed {...args} rows={longRows} holdOlderPages />,
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const scroll = await canvas.findByTestId(feedScrollId);
    await waitFor(() => expect(scrolledToEnd(scroll)).toBe(true));
    // At the top, the page before is already on its way.
    await scrollToTop(scroll);
    await expect(
      canvas.getByRole('progressbar', { name: earlierFeedLoadingLabel }),
    ).toBeVisible();
    // A screen down, past the top group, which an older page can extend.
    scroll.scrollTop = scroll.clientHeight;
    scroll.dispatchEvent(new Event('scroll'));
    const marked = await markSettledMiddleOfView(scroll);
    const heightBefore = scroll.scrollHeight;
    sendOlderPage();
    await waitFor(() =>
      expect(scroll.scrollHeight).toBeGreaterThan(heightBefore),
    );
    // Older rows draw above what the reader is reading, which stays where it was once they measure.
    await markSettledMiddleOfView(scroll);
    await expect(
      Math.abs(marked.element.getBoundingClientRect().top - marked.top),
    ).toBeLessThan(2);
    // And they leave it there: nothing scrolls the Feed back to its newest row once the page has landed.
    await expect(await driftWhileUntouched(marked)).toBeLessThan(2);
    await expect(scrolledToEnd(scroll)).toBe(false);
  },
};

// The Feed opens on a newest page with no prompt in it, so the older page carries the Turn's one prompt in from history.
export const KeepsPlaceWhenAnOlderPromptLoads: Story = {
  render: (args) => (
    <PagedFeed {...args} rows={olderPromptRows} holdOlderPages />
  ),
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const scroll = await canvas.findByTestId(feedScrollId);
    await waitFor(() => expect(scrolledToEnd(scroll)).toBe(true));
    await scrollToTop(scroll);
    // A screen down from the top, where an older page draws above what is being read.
    scroll.scrollTop = scroll.clientHeight;
    scroll.dispatchEvent(new Event('scroll'));

    const marked = await markSettledMiddleOfView(scroll);
    const heightBefore = scroll.scrollHeight;
    sendOlderPage();
    await waitFor(() =>
      expect(scroll.scrollHeight).toBeGreaterThan(heightBefore),
    );
    // The prompt that arrived is history, not one the reader sent: it pins nothing and the Feed stays where it was.
    await expect(await driftWhileUntouched(marked)).toBeLessThan(2);
    await expect(scrolledToEnd(scroll)).toBe(false);
  },
};

function ReopenedFeed({
  sessionId = 'restored-feed-test',
}: {
  sessionId?: string;
}): React.JSX.Element {
  const [open, setOpen] = useState(true);

  return (
    <>
      <Button
        label={switchSessionLabel}
        onPress={() => setOpen((current) => !current)}
      />
      {open && <Feed {...feedArgs} sessionId={sessionId} />}
    </>
  );
}

// Where it lands is read from the screen: a Feed opened on a remembered row has not measured the rows after it, so its length differs.
export const RestoresReadingAfterRemount: Story = {
  render: () => <ReopenedFeed />,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    const scroll = await canvas.findByTestId(feedScrollId);
    await waitFor(
      () => expect(scrolledToEnd(scroll)).toBe(true),
      scrollAwayWait,
    );
    await waitFor(async () => {
      scrollUp(scroll, scroll.clientHeight);
      await expect(scrolledToEnd(scroll)).toBe(false);
    }, scrollAwayWait);
    const read = await markSettledMiddleOfView(scroll);
    const text = read.element.textContent;
    const place = read.top - scroll.getBoundingClientRect().top;
    await userEvent.click(
      canvas.getByRole('button', { name: switchSessionLabel }),
    );
    await userEvent.click(
      canvas.getByRole('button', { name: switchSessionLabel }),
    );
    const restored = await canvas.findByTestId(feedScrollId);
    await waitFor(async () => {
      const again = markMiddleOfView(restored);
      const top = again.top - restored.getBoundingClientRect().top;

      await expect(again.element.textContent).toBe(text);
      await expect(Math.abs(top - place)).toBeLessThan(50);
    }, scrollAwayWait);
  },
};

export const UserScrollStopsRestoring: Story = {
  render: () => <ReopenedFeed sessionId="restore-user-scroll-test" />,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    const original = await canvas.findByTestId(feedScrollId);
    await waitFor(
      () => expect(scrolledToEnd(original)).toBe(true),
      scrollAwayWait,
    );
    scrollUp(original, original.clientHeight);
    await afterTwoFrames();
    await userEvent.click(
      canvas.getByRole('button', { name: switchSessionLabel }),
    );
    await userEvent.click(
      canvas.getByRole('button', { name: switchSessionLabel }),
    );
    const restored = await canvas.findByTestId(feedScrollId);
    await afterTwoFrames();
    scrollUp(restored, restored.clientHeight);
    const chosen = await markSettledMiddleOfView(restored);
    await expect(await driftWhileUntouched(chosen)).toBeLessThan(3);
  },
};

const switchSessionLabel = 'Switch Session';

const returnToSessionLabel = 'Return to Session';

function RetainedFeed(): React.JSX.Element {
  const [visible, setVisible] = useState(true);

  return (
    <>
      <Button
        label={visible ? switchSessionLabel : returnToSessionLabel}
        onPress={() => setVisible((current) => !current)}
      />
      <RetainedPageVisibility value={visible}>
        <View
          aria-hidden={!visible}
          className={visible ? 'flex-1' : 'flex-1 web:invisible'}
        >
          <PagedFeed {...feedArgs} rows={longRows} />
        </View>
      </RetainedPageVisibility>
    </>
  );
}

function returningToRetainedFeed(readingHistory: boolean): Story {
  return {
    render: () => <RetainedFeed />,
    play: async ({ canvas, userEvent }) => {
      await settleLayout('wide');

      const scroll = await canvas.findByTestId(feedScrollId);
      const feed = within(scroll);

      await waitFor(() => expect(scrolledToEnd(scroll)).toBe(true));

      if (readingHistory) await scrollAwayFromEnd(canvas, scroll);

      const reading = readingHistory
        ? await markSettledMiddleOfView(scroll)
        : undefined;

      const text = reading?.element.textContent;

      await userEvent.click(
        canvas.getByRole('button', { name: switchSessionLabel }),
      );

      const returnToSession = await canvas.findByRole('button', {
        name: returnToSessionLabel,
      });

      await expect(scroll).not.toBeVisible();
      await expect(canvas.queryByLabelText(/^Jump to latest/)).toBeNull();

      sendRow(arrivingRow);

      if (!reading) await feed.findByText(arrivingMessage);

      await userEvent.click(returnToSession);
      await waitFor(() => expect(scroll).toBeVisible());

      if (reading) {
        await expect(
          await canvas.findByRole('button', {
            name: 'Jump to latest, new rows',
          }),
        ).toBeVisible();
        await waitFor(async () => {
          const returned = await markSettledMiddleOfView(scroll);
          await expect(returned.element.textContent).toBe(text);
          await expect(Math.abs(returned.top - reading.top)).toBeLessThan(2);
          await expect(scrolledToEnd(scroll)).toBe(false);
        }, scrollAwayWait);
      } else {
        await waitFor(() => expect(scrolledToEnd(scroll)).toBe(true));
        await expect(feed.getByText(arrivingMessage)).toBeVisible();
      }
    },
  };
}

export const FollowsEndOnReturn = returningToRetainedFeed(false);

export const KeepsReadingPlaceOnReturn = returningToRetainedFeed(true);

const deepMessage = 'The first message in the deep Feed.';

// A Feed read without a Composer, as a Subagent's is, opens on its first row however long it is.
export const OpensADeepFeedOnItsFirstRow: Story = {
  render: (args) => (
    <PagedFeed
      {...args}
      rows={recordedDeepFeed}
      opensAtStart
      pageLength={recordedDeepFeed.length}
      sessionId="deep-feed-test"
    />
  ),
  play: async ({ canvas }) => {
    await settleLayout('wide');
    const scroll = await canvas.findByTestId(feedScrollId);
    await waitFor(
      () => expect(within(scroll).getByText(deepMessage)).toBeVisible(),
      scrollAwayWait,
    );
    await expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight);
    await expect(scroll.scrollTop).toBe(0);
  },
};
