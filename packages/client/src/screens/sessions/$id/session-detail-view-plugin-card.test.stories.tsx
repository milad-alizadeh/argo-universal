import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { JSX } from 'react';
import { expect, waitFor, within } from 'storybook/test';
import {
  coverageCard,
  coverageCardSummary,
  issueCardFullView,
  issueCardSummary,
  issueTrackerCard,
  listCard,
  listCardRow,
  menuRowCard,
  menuRowLabel,
  sessionRowBranch,
  sessionRowTitle,
  sessionsCard,
} from './sections/plugin-card.mocks';
import type { SessionDetailViewProps } from './session-detail-view';
import { FramedSessionPreview } from './session-detail-view-framed.mocks';
import {
  pullRequestMocks,
  withPullRequests,
} from './session-detail-view-pull-request.mocks';
import { idleSession } from './session-detail-view.mocks';

const session = withPullRequests(idleSession, [pullRequestMocks.checksPassed]);

const meta = {
  title: 'Tests/Screens/Sessions/Session/PluginCard',
  parameters: { screenPreview: true },
  args: {
    view: {
      state: 'open',
      ...session,
      pluginCards: [issueTrackerCard, coverageCard],
    },
  },
  render: ({ view }): JSX.Element => <FramedSessionPreview {...view} />,
  beforeEach: (): Promise<void> => settleLayout(1920),
} satisfies Meta<{ view: SessionDetailViewProps }>;

export default meta;

type Story = StoryObj<typeof meta>;

const workbenchId = 'desktop-workbench';

// Argo owns the order: its own cards first, then each Plugin's in the order the Slot gives them.
export const CardsFollowArgosInTheWorkbench: Story = {
  play: async ({ canvas }) => {
    const workbench = within(await canvas.findByTestId(workbenchId));
    await waitFor(() =>
      expect(workbench.getByText(issueCardSummary)).toBeVisible(),
    );
    await expect(workbench.getByText(coverageCardSummary)).toBeVisible();

    const changes = workbench
      .getByTestId('workbench-changes')
      .getBoundingClientRect();

    const issue = workbench
      .getByTestId('workbench-plugin:issue-tracker/issue')
      .getBoundingClientRect();

    const coverage = workbench
      .getByTestId('workbench-plugin:coverage/coverage')
      .getBoundingClientRect();

    await expect(changes.top).toBeLessThan(issue.top);
    await expect(issue.top).toBeLessThan(coverage.top);
  },
};

export const CardOpensItsInspectorTab: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Open Issue overview' }),
    );

    const tab = within(await canvas.findByRole('tabpanel', { name: 'Issue' }));
    await waitFor(() => expect(tab.getByText(issueCardFullView)).toBeVisible());
  },
};

// A card the Plugin gave no full view stays a card: its body presses nothing.
export const CardWithoutAFullViewOpensNothing: Story = {
  play: async ({ canvas }) => {
    await canvas.findByTestId(workbenchId);
    await expect(
      canvas.queryByRole('button', { name: 'Open Coverage overview' }),
    ).toBeNull();
    await expect(
      canvas.queryByRole('tabpanel', { name: 'Coverage' }),
    ).toBeNull();
  },
};

// A press on the middle of a row that presses nothing is a press on the card's body, so it opens the card's tab.
export const PressingARowInACardOpensItsTab: Story = {
  args: { view: { state: 'open', ...session, pluginCards: [listCard] } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByText(listCardRow));

    const tab = within(await canvas.findByRole('tabpanel', { name: 'Rows' }));
    await waitFor(() => expect(tab.getByText(issueCardFullView)).toBeVisible());
  },
};

const roundedBackground =
  (clear: string) =>
  (node: Element): boolean => {
    const { borderTopLeftRadius, backgroundColor, borderTopWidth } =
      getComputedStyle(node);

    const outlined = Number.parseFloat(borderTopWidth) > 0;

    return (
      Number.parseFloat(borderTopLeftRadius) > 0 &&
      (backgroundColor !== clear || outlined)
    );
  };

// A surface is anything drawn with rounded corners over a background or inside an edge. The card is a section of the Workbench's one glass panel, so nothing in it draws a surface: its wrapper's background is what none looks like.
const surfacesIn = (element: HTMLElement): Element[] =>
  [...element.querySelectorAll('*')].filter(
    roundedBackground(getComputedStyle(element).backgroundColor),
  );

export const AListInACardDrawsNoCardOfItsOwn: Story = {
  args: { view: { state: 'open', ...session, pluginCards: [listCard] } },
  play: async ({ canvas }) => {
    const card = await canvas.findByTestId(
      'workbench-plugin:issue-tracker/rows',
    );

    await canvas.findByText(listCardRow);
    await expect(surfacesIn(card)).toHaveLength(0);
  },
};

// A Sessions row draws through FieldLink (a link named by its title and value), and its title and branch never run together.
export const ASessionRowKeepsAGapBeforeItsBranch: Story = {
  args: { view: { state: 'open', ...session, pluginCards: [sessionsCard] } },
  play: async ({ canvas }) => {
    await canvas.findByRole('link', {
      name: `${sessionRowTitle}, ${sessionRowBranch}`,
    });

    const title = canvas.getByText(sessionRowTitle).getBoundingClientRect();
    const branch = canvas.getByText(sessionRowBranch).getBoundingClientRect();

    await expect(branch.left - title.right).toBeGreaterThan(0);
  },
};

// A row with a menu and no press of its own leaves a click to the card: its centre opens the tab, and right-click still opens the menu.
export const AMenuRowInACardOpensTheTabAndKeepsItsMenu: Story = {
  args: { view: { state: 'open', ...session, pluginCards: [menuRowCard] } },
  play: async ({ canvas, userEvent }) => {
    const row = await canvas.findByText(menuRowLabel);

    await userEvent.pointer({ keys: '[MouseRight]', target: row });

    const portal = within(document.body);

    await portal.findByRole('menu');
    // The menu's rows are queryable while its entrance still has zero opacity.
    await settleOverlays();
    await expect(
      within(portal.getByRole('menu')).getByRole('menuitem', {
        name: 'Archive',
      }),
    ).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(row);

    const tab = within(
      await canvas.findByRole('tabpanel', { name: 'Menu rows' }),
    );

    await waitFor(() => expect(tab.getByText(issueCardFullView)).toBeVisible());
  },
};
