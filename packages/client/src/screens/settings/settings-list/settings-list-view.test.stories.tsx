import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import { expect, waitFor } from 'storybook/test';
import { SidebarFrame } from '../../../../mocks/sessions-list/sidebar-frame.test.mocks';
import {
  allPagesNavigate,
  searchNarrowsThePages,
  searchSaysWhenNothingMatches,
} from '../../../../mocks/settings/settings-list-navigation.test.mocks';
import {
  meta as settingsListTestMeta,
  type Story,
} from '../../../../mocks/settings/settings-list-story.test.mocks';
import { tabletPortraitKeepsEveryPage } from '../../../../mocks/settings/settings-list-tablet.test.mocks';
import {
  searchFindsAppearance,
  themeChoosesInPlace,
} from '../../../../mocks/settings/settings-list-theme.test.mocks';
import { SettingsListView } from './settings-list-view';
import { pairedSettings } from './settings-list-view-fixtures';

const notificationsName = /^Notifications(?:,|$)/;

const current = 'aria-current';

const meta = { ...settingsListTestMeta, title: 'Tests/Screens/Settings' };

export default meta;

export const AllPagesNavigatePhone = allPagesNavigate(layoutWidths.phone);

export const AllPagesNavigateWide = allPagesNavigate(layoutWidths.wide);

// iPad Pro 11in and iPad Air, held in portrait: medium, not a phone.
export const AllPagesStayOnATabletInPortrait = tabletPortraitKeepsEveryPage(
  834,
  1194,
);

export const AllPagesStayOnASmallerTabletInPortrait =
  tabletPortraitKeepsEveryPage(820, 1180);

export const WaitingForData: Story = {
  args: { projectCount: 0, agentCount: 0 },
  play: async ({ canvas }) => {
    for (const width of [390, 1440]) {
      await settleLayout(width);
      await expect(
        canvas.getByRole('link', { name: /^Projects(?:,|$)/ }),
      ).toBeVisible();
      await expect(
        canvas.getByRole('link', { name: /^Agents(?:,|$)/ }),
      ).toBeVisible();
      await expect(canvas.getAllByText('0', { exact: true })).toHaveLength(2);
      await expect(canvas.queryByText(/^Projects will/)).toBeNull();
      await expect(canvas.queryByText(/^Registered Agents will/)).toBeNull();
      await expect(
        canvas.getByRole('link', { name: /^Accounts(?:,|$)/ }),
      ).toBeVisible();
    }
  },
};

export const ChildSelectionAndAttention: Story = {
  args: {
    selectedPath: '/settings/projects/example-project',
    projectsNeedAttention: true,
  },
  play: async ({ canvas }) => {
    for (const width of [390, 1440]) {
      await settleLayout(width);
      await waitFor(() =>
        expect(
          canvas
            .getByRole('link', { name: /^Projects(?:,|$)/ })
            .getAttribute(current),
        ).toBe(width === 390 ? null : 'page'),
      );
      await expect(
        canvas.getByRole('link', { name: 'Projects, 1, needs attention' }),
      ).toBeVisible();
      await expect(
        canvas.getByRole('link', { name: 'Agents, 1' }),
      ).toBeVisible();
    }
  },
};

export const TheSearchNarrowsThePagesPhone = searchNarrowsThePages(
  layoutWidths.phone,
);

export const TheSearchNarrowsThePagesWide = searchNarrowsThePages(
  layoutWidths.wide,
);

export const TheSearchSaysWhenNothingMatchesPhone =
  searchSaysWhenNothingMatches(layoutWidths.phone);

export const TheSearchSaysWhenNothingMatchesWide = searchSaysWhenNothingMatches(
  layoutWidths.wide,
);

export const ThemeChoosesInPlacePhone = themeChoosesInPlace(layoutWidths.phone);

export const ThemeChoosesInPlaceWide = themeChoosesInPlace(layoutWidths.wide);

export const TheSearchFindsAppearancePhone = searchFindsAppearance(
  layoutWidths.phone,
);

export const TheSearchFindsAppearanceWide = searchFindsAppearance(
  layoutWidths.wide,
);

/*
 * Looking at a Server this Device paired with: no Devices row, and Appearance under a heading that names this Device
 * rather than under Theme (ADR-0022).
 */
export const APairedServerHasNoDevicesAndNamesThisDevice: Story = {
  args: pairedSettings,
  play: async ({ canvas }) => {
    await settleLayout('wide');
    await waitFor(() =>
      expect(
        canvas.getByRole('link', { name: /^Servers, Studio/ }),
      ).toBeVisible(),
    );
    await expect(canvas.queryByRole('link', { name: /^Devices/ })).toBeNull();
    await expect(
      await canvas.findByRole('heading', { name: 'This Device' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'Appearance' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: notificationsName }),
    ).toBeVisible();
    await expect(
      canvas.getAllByRole('heading').map((heading) => heading.textContent),
    ).toEqual(['Workspace', 'Account', 'Connection', 'This Device']);
  },
};

// A paired Device's Notifications link opens its page and is the selected row while that page shows.
export const APairedNotificationsLinkOpensAndMarksItsPage: Story = {
  args: { ...pairedSettings, selectedPath: '/settings/notifications' },
  beforeEach: () => settleLayout('wide'),
  play: async ({ canvas, args, userEvent }) => {
    const link = await canvas.findByRole('link', {
      name: notificationsName,
    });

    await expect(link).toHaveAttribute(current, 'page');
    await expect(
      canvas.getByRole('link', { name: /^Servers(?:,|$)/ }),
    ).not.toHaveAttribute(current);

    await userEvent.click(link);

    await expect(args.onSelect).toHaveBeenCalledWith('/settings/notifications');
  },
};

// The Frame supplies one equal inset for selected and unselected Settings rows.
export const FramedSidebarGutters: Story = {
  args: { selectedPath: '/settings/projects' },
  parameters: { screenPreview: true },
  beforeEach: () => settleLayout('wide'),
  render: (args) => (
    <SidebarFrame>
      <SettingsListView {...args} />
    </SidebarFrame>
  ),
  play: async ({ canvas, userEvent }) => {
    const pane = await canvas.findByTestId('desktop-list');

    const selected = await canvas.findByRole('link', {
      name: /^Projects(?:,|$)/,
    });

    const other = await canvas.findByRole('link', { name: /^Agents(?:,|$)/ });

    await expect(selected).toHaveAttribute(current, 'page');
    const divider = canvas.getByRole('separator', { name: 'Resize sidebar' });
    const initialWidth = pane.getBoundingClientRect().width;

    await expectRowsInFrame(pane, [selected, other]);
    divider.focus();
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}');
    await expectRowsInFrame(pane, [selected, other]);
    await userEvent.keyboard(
      '{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}',
    );
    await expectRowsInFrame(pane, [selected, other]);

    await expect(pane.getBoundingClientRect().width).toBeGreaterThan(
      initialWidth,
    );
  },
};

async function expectRowsInFrame(
  pane: HTMLElement,
  rows: HTMLElement[],
): Promise<void> {
  for (const row of rows) {
    const region = pane.getBoundingClientRect();
    const bounds = row.getBoundingClientRect();
    const left = bounds.left - region.left;
    const right = region.right - bounds.right;

    await expect(left).toBeGreaterThan(0);
    await expect(right).toBeGreaterThan(0);
  }
}
