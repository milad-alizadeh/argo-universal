import { settleLayout } from '@repo/kit/mocks/story-layout';
import { View } from 'react-native';
import { expect, fn, waitFor } from 'storybook/test';
import { userEvent as browserUser } from 'vitest/browser';
import { fadedEdges } from '../../../../../mocks/scroll-fade';
import { firstAndLastRowsReachable } from '../../../../../mocks/sessions-list/first-and-last-rows.test.mocks';
import { insertSessionWithoutOverlap } from '../../../../../mocks/sessions-list/insert-session.test.mocks';
import { memoizedRows } from '../../../../../mocks/sessions-list/memoized-rows.test.mocks';
import {
  emptyCopy,
  oneList,
} from '../../../../../mocks/sessions-list/one-list.test.mocks';
import { phoneProjectMenu } from '../../../../../mocks/sessions-list/phone-project-menu.test.mocks';
import {
  exampleProjectName,
  meta as sessionsListMeta,
  newSessionLabel,
  onNewSession,
  onProjectSettings,
  projectButtonName,
  projectSettingsLabel,
  sessionsScrollId,
  type Story,
} from '../../../../../mocks/sessions-list/sessions-list-story-context.test.mocks';
import { SidebarFrame } from '../../../../../mocks/sessions-list/sidebar-frame.test.mocks';
import { SessionsList } from './sessions-list';
import { projectWithoutSessions } from './sessions-list-fixtures';
import { NoSessionsYet } from './sessions-list-rows';
import { largeSessions, sessionsListProps } from './sessions-list.mocks';

const expandedAttribute = 'aria-expanded';

const meta = { ...sessionsListMeta, title: 'Tests/Sessions/SessionsList' };

export default meta;

export const MemoizedRows: Story = {
  ...memoizedRows,
  name: 'Controlled selection and updates',
};

export const ProjectActions: Story = {
  beforeEach: () => settleLayout('wide'),
  play: async ({ canvas, userEvent }) => {
    const heading = await canvas.findByRole('button', {
      name: exampleProjectName,
    });

    await waitFor(() => expect(heading).toBeVisible());
    await browserUser.hover(heading);

    const settings = canvas.getByRole('button', {
      name: projectButtonName(projectSettingsLabel),
    });

    const newSession = canvas.getByRole('button', {
      name: projectButtonName(newSessionLabel),
    });

    await expect(settings).toBeVisible();
    await expect(newSession).toBeVisible();
    await userEvent.click(settings);
    await expect(onProjectSettings).toHaveBeenCalledWith(
      exampleProjectName,
      sessionsListProps.projects[0]?.id,
    );
    await userEvent.click(newSession);
    await expect(onNewSession).toHaveBeenCalledWith(
      sessionsListProps.projects[0]?.id,
    );
    await expect(heading).toHaveAttribute(expandedAttribute, 'true');
    await userEvent.click(heading);
    await expect(heading).toHaveAttribute(expandedAttribute, 'false');
    await expect(heading).toHaveAccessibleName('Example Project');
    await browserUser.hover(heading);
    await userEvent.click(newSession);
    await expect(heading).toHaveAttribute(expandedAttribute, 'false');
  },
};

const emptyProjectButton = { name: 'Empty Project' };

const emptyMessage = /No Sessions yet/;

export const EmptyProjectsStartCollapsed: Story = {
  args: projectWithoutSessions,
  play: async ({ canvas }) => {
    const emptyProject = await canvas.findByRole('button', emptyProjectButton);

    const populatedProject = canvas.getByRole('button', {
      name: exampleProjectName,
    });

    await expect(populatedProject).toHaveAttribute(expandedAttribute, 'true');
    await expect(emptyProject).toHaveAttribute(expandedAttribute, 'false');
    await expect(canvas.queryByText(emptyMessage)).not.toBeInTheDocument();
  },
};

export const ExpandEmptyProject: Story = {
  args: projectWithoutSessions,
  play: async ({ canvas, userEvent }) => {
    const emptyProject = await canvas.findByRole('button', emptyProjectButton);

    await userEvent.click(emptyProject);
    await expect(emptyProject).toHaveAttribute(expandedAttribute, 'true');
    await expect(await canvas.findByText(emptyMessage)).toBeVisible();
  },
};

export const CollapseEmptyProject: Story = {
  args: projectWithoutSessions,
  play: async ({ canvas, userEvent }) => {
    const emptyProject = await canvas.findByRole('button', emptyProjectButton);

    await userEvent.click(emptyProject);
    await canvas.findByText(emptyMessage);

    await userEvent.click(emptyProject);
    await expect(emptyProject).toHaveAttribute(expandedAttribute, 'false');
    await waitFor(() =>
      expect(canvas.queryByText(emptyMessage)).not.toBeInTheDocument(),
    );
  },
};

export const PhoneProjectMenu = phoneProjectMenu;

// One list's search results: no Project headings, each row showing how long ago it was active, as Android's search always lists them.
export const FlatSearchResults: Story = {
  args: { query: 'a', view: { ...sessionsListProps.view, group: 'none' } },
  play: async ({ canvas }) => {
    const [firstSession] = sessionsListProps.sessions;

    if (!firstSession) throw new Error('Missing Session mock');

    const [firstRow] = await canvas.findAllByText(firstSession.title);
    await expect(firstRow).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: exampleProjectName }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole('button', {
        name: projectButtonName(newSessionLabel),
      }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.getAllByText(/^(now|\d+[mhdw])$/).length,
    ).toBeGreaterThan(0);
  },
};

export const OneList = oneList;

export const EmptyOneListActive = emptyCopy(
  { group: 'none' },
  'No active Sessions',
);

export const EmptyOneListAll = emptyCopy(
  { group: 'none', status: 'all' },
  'No Sessions',
);

export const SearchMissInAll = emptyCopy(
  { status: 'all', query: 'xyz' },
  'No matching Sessions',
  /"xyz"/,
);

export const InsertSessionWithoutOverlap = insertSessionWithoutOverlap;

export const FirstAndLastRowsReachable = firstAndLastRowsReachable;

export const LargeListRendersWindow: Story = {
  parameters: { screenPreview: true },
  render: (args) => (
    <View className="flex-1 w-full wide:w-frame-list" style={{ minHeight: 0 }}>
      <SessionsList {...args} sessions={largeSessions} />
    </View>
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Large Session 0')).toBeVisible();
    await expect(canvas.queryByText('Large Session 1999')).toBeNull();
    await expect(
      canvas.getAllByRole('button', { name: /^Large Session \d+, Idle$/ })
        .length,
    ).toBeLessThan(100);
  },
};

const reportRows = fn<(ids: readonly string[]) => void>();

function rowsInsideViewport(scroll: HTMLElement): string[] {
  const viewport = scroll.getBoundingClientRect();
  const rows = scroll.querySelectorAll('[data-testid="session-row-surface"]');

  return Array.from(rows).flatMap((row) => {
    const bounds = row.getBoundingClientRect();
    const label = row.querySelector('[aria-label^="Large Session "]');
    const number = /Large Session (\d+),/.exec(
      label?.getAttribute('aria-label') ?? '',
    )?.[1];

    return number &&
      bounds.top < viewport.bottom &&
      bounds.bottom > viewport.top
      ? [`large-${number}`]
      : [];
  });
}

export const ReportsVisibleSessionsWhileScrolling: Story = {
  args: {
    sessions: largeSessions.slice(0, 100),
    view: { ...sessionsListProps.view, group: 'project' },
    plugins: { rows: new Map(), onRowsDrawn: reportRows },
  },
  beforeEach: async () => {
    reportRows.mockClear();
    await settleLayout('wide');
  },
  play: async ({ canvas, userEvent }) => {
    const scroll = await canvas.findByTestId(sessionsScrollId);
    const project = await canvas.findByRole('button', {
      name: exampleProjectName,
    });

    await expectReportedRows(scroll, 'large-0');
    await userEvent.click(project);
    await waitFor(() => expect(reportRows.mock.lastCall?.[0]).toEqual([]));
    await userEvent.click(project);
    await expectReportedRows(scroll, 'large-0');

    for (const fraction of [0.3, 0.6, 1]) {
      scroll.scrollTop = scroll.scrollHeight * fraction;
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
    }

    await expectReportedRows(scroll, 'large-99');
  },
};

function expectReportedRows(
  scroll: HTMLElement,
  session: string,
): Promise<void> {
  return waitFor(async () => {
    const reported = reportRows.mock.lastCall?.[0];

    await expect(reported).toContain(session);
    await expect(new Set(reported)).toEqual(
      new Set(rowsInsideViewport(scroll)),
    );
  });
}

export const ScrollFade: Story = {
  parameters: { screenPreview: true },
  render: (args) => (
    <View className="flex-1 w-full wide:w-frame-list" style={{ minHeight: 0 }}>
      <SessionsList {...args} sessions={largeSessions.slice(0, 40)} />
    </View>
  ),
  play: async ({ canvas }) => {
    if ('__vitest_browser__' in globalThis) await settleLayout('phone');
    const scroll = await canvas.findByTestId(sessionsScrollId);
    scroll.scrollTop = 0;
    // The last rows always sink into the bottom edge; the top fades once rows scroll under it.
    await waitFor(() =>
      expect(fadedEdges(scroll)).toEqual({ top: false, bottom: true }),
    );
    scroll.scrollTop = 200;
    await waitFor(() =>
      expect(fadedEdges(scroll)).toEqual({ top: true, bottom: true }),
    );
    scroll.scrollTop = scroll.scrollHeight;
    await waitFor(() =>
      expect(fadedEdges(scroll)).toEqual({ top: true, bottom: true }),
    );
  },
};

// Measure the public row surfaces against the usable scroll viewport at each sidebar width.
function sidebarGutters(width: number, grouped: boolean): Story {
  const selected = sessionsListProps.sessions[0];

  if (!selected) throw new Error('Recorded catalog needs a Session');

  return {
    args: {
      selectedSessionId: selected.sessionId,
      view: { ...sessionsListProps.view, group: grouped ? 'project' : 'none' },
    },
    beforeEach: () => settleLayout('wide'),
    render: (args) => (
      <View style={{ width, height: 500 }}>
        <SessionsList {...args} />
      </View>
    ),
    play: async ({ canvas }) => {
      const scroll = await canvas.findByTestId(sessionsScrollId);
      const rows = await canvas.findAllByTestId('session-row-surface');
      await expect(rows.length).toBeGreaterThan(1);

      const viewport = scroll.getBoundingClientRect();

      for (const row of rows.slice(0, 2)) {
        const bounds = row.getBoundingClientRect();
        const left = bounds.left - viewport.left;

        await expect(left).toBeGreaterThan(0);
      }

      const heading = canvas.queryByRole('button', {
        name: exampleProjectName,
      });

      await expect(Boolean(heading)).toBe(grouped);
    },
  };
}

export const NarrowSidebarGutters = sidebarGutters(240, true);

export const DefaultSidebarGutters = sidebarGutters(312, false);

export const ExpandedSidebarGutters = sidebarGutters(420, true);

// Include the Frame's offered column as well as the Sessions list's own inset.
export const FramedSidebarGutters: Story = {
  args: { selectedSessionId: sessionsListProps.sessions[0]?.sessionId },
  parameters: { screenPreview: true },
  beforeEach: () => settleLayout('wide'),
  render: (args) => (
    <SidebarFrame>
      <SessionsList {...args} />
    </SidebarFrame>
  ),
  play: async ({ canvas }) => {
    const region = await canvas.findByTestId('desktop-list');
    const row = (await canvas.findAllByTestId('session-row-surface'))[0];

    if (!row) throw new Error('Recorded catalog needs a Session');
    await waitFor(async () => {
      const pane = region.getBoundingClientRect();
      const bounds = row.getBoundingClientRect();
      const left = bounds.left - pane.left;

      await expect(left).toBeGreaterThan(0);
    });
  },
};

// Narrower than the empty state's one-line width, as a phone column is at the largest text size.
const narrowColumn = 90;

/*
 * The empty state tells the person what to expect, so a narrow column (a phone at the largest text size) wraps it
 * onto a second line instead of clipping it to "No Sessions...".
 */
export const EmptyStateWrapsWhenNarrow: Story = {
  render: () => (
    <View style={{ width: narrowColumn }}>
      <NoSessionsYet />
    </View>
  ),
  play: async ({ canvas }) => {
    const text = await canvas.findByText(/No Sessions/);

    const lineHeight = Number.parseFloat(getComputedStyle(text).lineHeight);

    // Wrapped, the copy is taller than one line; clipped to one line it is one line and overflows sideways.
    await expect(text.getBoundingClientRect().height).toBeGreaterThan(
      lineHeight * 1.5,
    );
    await expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth);
  },
};
