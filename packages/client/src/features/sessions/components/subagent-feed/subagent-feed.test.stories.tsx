import { eachLayout, settleLayout } from '@repo/kit/mocks/story-layout';
import type { StoryObj } from '@storybook/react-native-web-vite';
import { View } from 'react-native';
import { expect, fn, screen, waitFor } from 'storybook/test';
import { subagentMetrics } from '../subagent-list/subagent-format';
import { SubagentFeed } from './subagent-feed';
import { nothingReportedSubagentFeed } from './subagent-feed-fixtures';
import { subagentFeedBackLabel } from './subagent-feed-header';
import { subagentFeedMeta } from './subagent-feed-meta';
import {
  SubagentFeedInspector,
  SubagentFeedSheet,
} from './subagent-feed-presentations.mocks';
import {
  emptyFeed,
  finishedSubagent,
  longPromptFeed,
  ownReplyFeed,
  reportedFeed,
  runningSubagent,
  startingSubagent,
  subagentFeedNow,
} from './subagent-feed.mocks';
import feedMeta from './subagent-feed.stories';

const meta = {
  ...feedMeta,
  title: 'Tests/Sessions/SubagentFeed',
  args: { ...feedMeta.args, onBack: fn() },
};

export default meta;

type Story = StoryObj<typeof meta>;

const incomingMessage = /^Use apply_patch to change beta to gamma/;

const reportedText = 'Two packages.';

const subagentHeading = { name: 'Find every Feed reader' };

const runningMeta = subagentFeedMeta(runningSubagent, subagentFeedNow);

// Only the Inspector draws the meta line; the Sheet's own header names the page instead.
export const MetaLineOnlyInTheInspector: Story = {
  play: async ({ canvas }) =>
    eachLayout(async (wide) => {
      await waitFor(() =>
        wide
          ? expect(canvas.getByText(runningMeta)).toBeVisible()
          : expect(canvas.queryByText(runningMeta)).toBeNull(),
      );
    }),
};

export const BackToTheList: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await settleLayout('wide');
    await userEvent.click(
      canvas.getByRole('button', { name: subagentFeedBackLabel }),
    );
    await expect(args.onBack).toHaveBeenCalled();
  },
};

// Opened on the Subagent's Feed, the sheet draws its title and Close: no list was shown, so there is no Back (ADR-0077).
export const AsAPageSheet: Story = {
  render: (args) => <SubagentFeedSheet {...args} />,
  play: async () => {
    await settleLayout('phone');
    await expect(
      await screen.findByRole('heading', subagentHeading),
    ).toBeVisible();
    // A row shows once the list has placed it, a frame after the page opens.
    await waitFor(() =>
      expect(screen.getAllByText(incomingMessage)[0]).toBeVisible(),
    );
    await expect(screen.getByRole('button', { name: 'Close' })).toBeVisible();
    await expect(
      screen.queryByRole('button', { name: subagentFeedBackLabel }),
    ).toBeNull();
  },
};

// The model and tokens are the page header's subtitle: once, under the Subagent's title, within the header Close sits in (ADR-0077).
export const ModelAndTokensUnderTheTitle: Story = {
  render: (args) => <SubagentFeedSheet {...args} />,
  play: async () => {
    await settleLayout('phone');
    const metrics = subagentMetrics(runningSubagent);
    const heading = await screen.findByRole('heading', subagentHeading);
    const subtitle = await screen.findByText(metrics);
    const close = screen.getByRole('button', { name: 'Close' });
    const subtitleBox = subtitle.getBoundingClientRect();

    await expect(screen.getAllByText(metrics)).toHaveLength(1);
    await expect(subtitleBox.top).toBeGreaterThanOrEqual(
      heading.getBoundingClientRect().bottom - 1,
    );
    await expect(subtitleBox.top).toBeLessThan(
      close.getBoundingClientRect().bottom,
    );
  },
};

// A short Subagent Feed has no Composer to rest against, so its first row sits at the top of the Feed, not at the bottom.
const startsAtTheTop = async (
  within: Pick<typeof screen, 'findByTestId' | 'getByRole'>,
): Promise<void> => {
  const row = within.getByRole('status', { name: 'Starting 2s' });
  const scroll = await within.findByTestId('feed-scroll');
  const rowBox = row.getBoundingClientRect();
  const scrollBox = scroll.getBoundingClientRect();

  await expect(rowBox.top - scrollBox.top).toBeLessThan(
    scrollBox.bottom - rowBox.bottom,
  );
};

export const StartsAtTheTopInTheInspector: Story = {
  args: { subagent: startingSubagent, feed: emptyFeed },
  render: (args) => <SubagentFeedInspector {...args} />,
  play: async ({ canvas }) => {
    await settleLayout('wide');
    await startsAtTheTop(canvas);
  },
};

// The phone Sheet's pushed page at full height: the Feed fills a viewport taller than its rows.
export const StartsAtTheTopOnAPhone: Story = {
  args: { subagent: startingSubagent, feed: emptyFeed },
  render: (args) => (
    <View className="h-175">
      <SubagentFeed {...args} />
    </View>
  ),
  play: async ({ canvas }) => {
    await settleLayout('phone');
    await startsAtTheTop(canvas);
  },
};

export const ParentReportedResult: Story = {
  args: {
    subagent: finishedSubagent,
    feed: reportedFeed,
  },
  play: async ({ canvas }) => {
    await settleLayout('wide');
    await expect(
      canvas.getByText('Reported to the parent Session'),
    ).toBeVisible();
    await expect(canvas.getByText(reportedText)).toBeVisible();
    await expect(canvas.getByText('Review complete.')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Source' })).toBeVisible();
  },
};

export const ChildReportedResult: Story = {
  args: { subagent: finishedSubagent, feed: ownReplyFeed },
  play: async ({ canvas }) => {
    await settleLayout('wide');
    await expect(canvas.getByText('Sent by this Agent')).toBeVisible();
    await expect(canvas.getByText(reportedText)).toBeVisible();
    await expect(
      canvas.queryByText('Reported to the parent Session'),
    ).toBeNull();
  },
};

const newSessionQuestion = 'What should we work on?';

// The question only draws on a wide window, which is where an empty Agent Feed used to ask it (#3212).
export const ReportsNoWork: Story = {
  args: nothingReportedSubagentFeed,
  play: async ({ canvas }) => {
    await settleLayout('wide');
    await expect(
      canvas.queryByRole('heading', { name: newSessionQuestion }),
    ).toBeNull();
  },
};

export const EarlierReports: Story = {
  args: { feed: reportedFeed, loadEarlierReports: fn() },
  play: async ({ canvas, userEvent, args }) => {
    await settleLayout('wide');
    await userEvent.click(
      canvas.getByRole('button', { name: 'Load earlier reports' }),
    );
    await expect(args.loadEarlierReports).toHaveBeenCalled();
  },
};

// In the narrow Inspector on a wide window, a long prompt bubble stays inside the Feed instead of overflowing its leading edge.
export const PromptStaysInsideInspector: Story = {
  args: { feed: longPromptFeed },
  render: (args) => <SubagentFeedInspector {...args} />,
  play: async ({ canvas }) => {
    await settleLayout('wide');
    const scroll = await canvas.findByTestId('feed-scroll');

    const prompt = await waitFor(() => {
      const [first] = canvas.getAllByText(/^You are running the/);

      if (!first) throw new Error('Incoming prompt is missing');

      return first;
    });

    const showMore = await canvas.findByRole('button', { name: 'Show more' });

    const scrollBox = scroll.getBoundingClientRect();
    const promptBox = prompt.getBoundingClientRect();
    const showMoreBox = showMore.getBoundingClientRect();

    await expect(promptBox.left).toBeGreaterThanOrEqual(scrollBox.left);
    await expect(promptBox.right).toBeLessThanOrEqual(scrollBox.right);
    await expect(showMoreBox.left).toBeGreaterThanOrEqual(scrollBox.left);
    await expect(showMoreBox.right).toBeLessThanOrEqual(scrollBox.right);
  },
};
