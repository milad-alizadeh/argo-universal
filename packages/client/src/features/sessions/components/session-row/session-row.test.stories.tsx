import { pressTarget } from '@repo/kit/mocks/press-target';
import { reduceMotion } from '@repo/kit/mocks/reduced-motion';
import { sampleEachFrame } from '@repo/kit/mocks/sample-each-frame';
import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import { sessionRows } from '@repo/mocks/app';
import { type JSX, useState } from 'react';
import { useSharedValue } from 'react-native-reanimated';
import { expect, fn, waitFor, within } from 'storybook/test';
import { statusDots } from '../../../../../mocks/session-row/session-row-status-dots.test.mocks';
import {
  metadata,
  meta as sessionRowTestMeta,
  running,
  statusParity,
  type Story,
} from '../../../../../mocks/session-row/session-row-story.test.mocks';
import { SessionRow } from './session-row';
import {
  archivedSession,
  coverageItem,
  issueItem,
  lintItem,
  moreIssue,
  moreIssueItem,
  pluginItemsSession,
  previewItem,
  rowIssue,
} from './session-row-fixtures';
import { type SessionRowProps, sessionRowLabel } from './session-row-props';
import { sessionRowMocks } from './session-row.mocks';

const meta = { ...sessionRowTestMeta, title: 'Tests/Sessions/SessionRow' };

export default meta;

export const Running = running;

function ControlledLogo({
  row,
  initiallyMoving,
}: {
  row: SessionRowProps;
  initiallyMoving: boolean;
}): JSX.Element {
  const motion = useSharedValue(initiallyMoving);

  return (
    <>
      <button onClick={(): void => motion.set(false)}>Cover list</button>
      <button onClick={(): void => motion.set(true)}>Show list</button>
      <SessionRow {...row} logoMotion={motion} />
    </>
  );
}

const restingAngle = 'rotate(0deg)';

function logoAngle(
  canvas: Parameters<NonNullable<Story['play']>>[0]['canvas'],
): string {
  const container = canvas.getByTestId('session-logo').parentElement;

  return container?.style.transform ?? '';
}

export const CoveredLogoStops: Story = {
  render: (args) => <ControlledLogo row={args} initiallyMoving />,
  play: async ({ canvas, userEvent }) => {
    await waitFor(() =>
      expect(logoAngle(canvas)).toMatch(/^rotate\((?!0deg\))/),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Cover list' }));
    await waitFor(() => expect(logoAngle(canvas)).toBe(restingAngle));
  },
};

export const ShownLogoResumes: Story = {
  render: (args) => <ControlledLogo row={args} initiallyMoving={false} />,
  play: async ({ canvas, userEvent }) => {
    await waitFor(() => expect(logoAngle(canvas)).toBe(restingAngle));
    await userEvent.click(canvas.getByRole('button', { name: 'Show list' }));
    await waitFor(() =>
      expect(logoAngle(canvas)).toMatch(/^rotate\((?!0deg\))/),
    );
  },
};

/*
 * Reanimated reads the setting when its module loads, before the story turns it on; the live reading stops the logo a
 * moment after mount, over a second later on a busy CI runner. The logo must be at rest for the last of these frames.
 */
const sampledFrames = 240;

const stillFrames = 20;

// Under Reduce Motion a running Session's logo holds still, as the shimmer and the retry arrow do.
export const LogoHoldsStillUnderReduceMotion: Story = {
  beforeEach: reduceMotion,
  render: (args) => <ControlledLogo row={args} initiallyMoving />,
  play: async ({ canvas }) => {
    await canvas.findByTestId('session-logo');

    const angles = await sampleEachFrame(
      () => {},
      () => (logoAngle(canvas) === restingAngle ? 0 : 1),
      sampledFrames,
    );

    await expect(new Set(angles.slice(-stillFrames))).toEqual(new Set([0]));
  },
};

// A Regular row draws the title and its status, never the Session's activity.
export const NoActivity: Story = {
  args: pluginItemsSession,
  play: async ({ canvas }) => {
    await settleLayout('phone');
    await expect(
      canvas.getByText(pluginItemsSession.session.title),
    ).toBeVisible();
    await expect(
      canvas.queryByText(pluginItemsSession.session.activity),
    ).not.toBeInTheDocument();
  },
};

// A screen reader reads a row through its press target's name, so the name carries what the row's lanes only draw.
const archivedName = { name: /, Archived$/ };

// The row draws its Plugin items as accessories, which leaves its press target without any content of its own.
function namedArchived(
  items: typeof archivedSession | typeof pluginItemsSession,
): Story {
  return {
    args: { ...items, session: sessionRows.archived },
    play: async ({ canvas }) => {
      await settleLayout('phone');
      await expect(canvas.getByRole('button', archivedName)).toBeVisible();
    },
  };
}

export const ArchivedNameWithItems = namedArchived(pluginItemsSession);

export const ArchivedName = namedArchived(archivedSession);

export const PluginItemTooltipWide: Story = {
  args: pluginItemsSession,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    await userEvent.hover(canvas.getByText(rowIssue));
    await expect(
      await within(document.body).findByRole('tooltip'),
    ).toHaveTextContent(issueItem.item.tooltip);
  },
};

// The link names its text and its Plugin.
const issueLink = { name: new RegExp(`^${rowIssue}, ${issueItem.pluginName}`) };

interface RowName {
  name: string;
}

const rowName = (session: SessionRowProps['session']): RowName => ({
  name: sessionRowLabel(session),
});

const idleRow = rowName(pluginItemsSession.session);

// Only an archived Session's row says so: a live row's name stops at its status.
export const LiveRowNameDoesNotSayArchived: Story = {
  args: pluginItemsSession,
  play: async ({ canvas }) => {
    await settleLayout('wide');
    await expect(canvas.getByRole('button', idleRow)).toBeVisible();
    await expect(
      canvas.queryByRole('button', archivedName),
    ).not.toBeInTheDocument();
  },
};

const morePluginItems = { name: /^\d+ more items?$/ };

export const PluginItems: Story = {
  args: { ...pluginItemsSession, onOpenPluginPage: fn() },
  play: async ({ canvas, userEvent, args }) => {
    await settleLayout('phone');
    // Argo's own items and the row's identity stay as they were.
    await expect(canvas.getByRole('button', idleRow)).toBeVisible();
    await expect(canvas.getByLabelText(/Change #44$/)).toBeVisible();

    for (const { item } of pluginItemsSession.plugins.items)
      await expect(canvas.getByText(item.text)).toBeVisible();

    // Only an item with a page is a link, and pressing it opens that page, not the Session.
    await expect(canvas.getAllByRole('link')).toHaveLength(1);
    await userEvent.click(canvas.getByRole('link', issueLink));
    await expect(args.onOpenPluginPage).toHaveBeenCalledWith(
      issueItem.pluginId,
      issueItem.item.action.path,
    );
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
};

function LatePluginItems(props: SessionRowProps): JSX.Element {
  const [loaded, setLoaded] = useState(false);

  return (
    <div onPointerDownCapture={() => setLoaded(true)}>
      <SessionRow {...props} plugins={loaded ? props.plugins : undefined} />
    </div>
  );
}

export const PluginItemsArriveDuringAPress: Story = {
  args: {
    ...pluginItemsSession,
    session: sessionRows.idle,
    pullRequest: undefined,
    onSelect: fn(),
  },
  render: (args) => <LatePluginItems {...args} />,
  beforeEach: () => settleLayout('phone'),
  play: async ({ canvas, userEvent, args }) => {
    const title = (): HTMLElement =>
      canvas.getByText(args.session.title, { exact: true });

    await userEvent.pointer({
      target: pressTarget(title()),
      keys: '[MouseLeft>]',
    });
    await expect(canvas.getByText(rowIssue, { exact: true })).toBeVisible();
    await userEvent.pointer({
      target: pressTarget(title()),
      keys: '[/MouseLeft]',
    });
    await expect(args.onSelect).toHaveBeenCalledWith(args.session.sessionId);
  },
};

// An item with no page has no press of its own: pressing it, tooltip or not, opens the Session.
export const PlainItemsOpenTheSession: Story = {
  args: { ...pluginItemsSession, onOpenPluginPage: fn() },
  play: async ({ canvas, userEvent, args }) => {
    await settleLayout('phone');

    for (const { item } of [previewItem, coverageItem])
      await userEvent.click(pressTarget(canvas.getByText(item.text)));

    await expect(args.onSelect).toHaveBeenCalledTimes(2);
    await expect(args.onSelect).toHaveBeenCalledWith(
      pluginItemsSession.session.sessionId,
    );
    await expect(args.onOpenPluginPage).not.toHaveBeenCalled();
  },
};

// "+N" lists each item that did not fit, as its glyph and text; one with a page opens it.
function moreItems(width: number): Story {
  return {
    args: { ...pluginItemsSession, onOpenPluginPage: fn() },
    play: async ({ canvas, userEvent, args }) => {
      await settleLayout(width);
      await expect(
        canvas.queryByText(lintItem.item.text),
      ).not.toBeInTheDocument();
      await userEvent.click(canvas.getByRole('button', morePluginItems));

      const more = await within(document.body).findByRole('dialog');

      // The popover fades in before its rows are visible.
      await waitFor(() =>
        expect(within(more).getByText(moreIssue)).toBeVisible(),
      );

      await expect(within(more).getByText(lintItem.item.text)).toBeVisible();
      await expect(
        within(more).queryByText(lintItem.pluginName),
      ).not.toBeInTheDocument();
      await userEvent.click(within(more).getByText(moreIssue));
      await expect(args.onOpenPluginPage).toHaveBeenCalledWith(
        moreIssueItem.pluginId,
        moreIssueItem.item.action.path,
      );
      await expect(args.onSelect).not.toHaveBeenCalled();
    },
  };
}

export const MorePluginItemsPhone = moreItems(layoutWidths.phone);

export const MorePluginItemsWide = moreItems(layoutWidths.wide);

export const Metadata = metadata;

export const PullRequestWithoutOtherMetadata: Story = {
  args: {
    session: sessionRows.idle,
    pullRequest: { number: 45, stage: 'open' },
  },
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const pullRequest = canvas.getByLabelText('Open Change #45');
    await expect(pullRequest).toBeVisible();
    await expect(canvas.queryByLabelText(/^Todos:/)).not.toBeInTheDocument();
    await expect(canvas.queryByLabelText(/^Agents:/)).not.toBeInTheDocument();
    await expect(canvas.queryByLabelText(/^Issue #/)).not.toBeInTheDocument();
  },
};

export const StatusParity = statusParity;

// A quiet Session's time ends its title line; a dot ends every row but an idle one's.
export const StatusDots = statusDots();

export const PlanAndSubagents: Story = {
  args: {
    session: sessionRowMocks.planAndSubagents,
  },
  play: async ({ canvas }) => {
    await settleLayout('phone');
    await expect(canvas.getByLabelText('Todos: 2 of 5 complete')).toBeVisible();
    await expect(canvas.queryByText('2/5')).not.toBeInTheDocument();
    await expect(canvas.getByLabelText('Agents: 2 running')).toHaveTextContent(
      '2',
    );
    await expect(canvas.getByTestId('subagents-status')).toBeVisible();
    await expect(
      canvas.getByLabelText('Background Tasks: 1 running'),
    ).toHaveTextContent('1');
    await expect(canvas.getByTestId('shells-status')).toBeVisible();
  },
};

export const NoPlanOrSubagents: Story = {
  args: { session: sessionRows.idle },
  play: async ({ canvas }) => {
    await settleLayout('phone');
    await expect(canvas.queryByLabelText(/^Todos:/)).not.toBeInTheDocument();
    await expect(canvas.queryByLabelText(/^Agents:/)).not.toBeInTheDocument();
    await expect(
      canvas.queryByTestId('session-issue-slot'),
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByTestId('session-pull-request-slot'),
    ).not.toBeInTheDocument();
  },
};

export const FinishedSubagents: Story = {
  args: {
    session: sessionRowMocks.finishedSubagents,
  },
  play: async ({ canvas }) => {
    await settleLayout('phone');
    // A finished Plan leaves no bar.
    await expect(canvas.queryByLabelText(/^Todos:/)).not.toBeInTheDocument();
    await expect(canvas.queryByLabelText(/^Agents:/)).not.toBeInTheDocument();
    await expect(
      canvas.queryByLabelText(/^Background Tasks:/),
    ).not.toBeInTheDocument();
    await expect(canvas.queryByTestId('shells-status')).not.toBeInTheDocument();
    await expect(
      canvas.queryByTestId('subagents-status'),
    ).not.toBeInTheDocument();
  },
};

export const LongTitleSelected: Story = {
  args: { session: sessionRows.longTitle, selected: true },
  play: async ({ canvas, userEvent, args }) => {
    await settleLayout('phone');

    const row = canvas.getByRole('button', {
      name: `${sessionRows.longTitle.title}, Idle`,
    });

    await expect(row).toHaveAttribute('aria-pressed', 'true');
    const title = canvas.getByText(sessionRows.longTitle.title);
    await expect(title).toBeVisible();
    await expect(args.onSelect).not.toHaveBeenCalled();
    await userEvent.click(row);
    await expect(args.onSelect).toHaveBeenCalledWith('session-long-title');
  },
};
