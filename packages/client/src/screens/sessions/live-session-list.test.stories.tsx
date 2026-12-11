import { renderCounter } from '@repo/kit/mocks/render-counts';
import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import { activeSessions, projectsList } from '@repo/mocks/app';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { Profiler } from 'react';
import { View } from 'react-native';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { FeedSessionRowProvider } from '#features/plugins';
import {
  type LiveSessionListFixture,
  LiveSessionListPreview,
  liveSessionListFixture,
  restoreWindowFocus,
} from '../../../mocks/sessions/live-session-list.mocks';
import { threeServerFixture } from '../../../mocks/sessions/three-server-session-list.mocks';
import {
  addNewRows,
  largeTwoServerFixture,
  longPairedServerName,
  miniSession,
  TwoServerSessionListPreview,
  twoServerFixture,
} from '../../../mocks/sessions/two-server-session-list.mocks';

const meta = {
  title: 'Tests/Screens/Sessions/LiveSessionList',
  // A return to the foreground forces the window's focus; give it back to the browser after each story.
  beforeEach: (): (() => void) => restoreWindowFocus,
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

type Mount = Parameters<NonNullable<Story['play']>>[0]['mount'];

const firstTitle = activeSessions.sessions[0]?.title ?? '';

const renders = renderCounter();

// The list is drawn, its subscription has started, and no read is still on its way.
async function openedList(
  mount: Mount,
  canvasElement: HTMLElement,
  fixture: LiveSessionListFixture,
): Promise<ReturnType<typeof within>> {
  await mount(
    <Profiler id={renders.id} onRender={renders.onRender}>
      <LiveSessionListPreview fixture={fixture} />
    </Profiler>,
  );
  const canvas = within(canvasElement);

  await expect(await canvas.findAllByText(firstTitle)).not.toHaveLength(0);
  await waitFor(() => expect(fixture.listUpdatesStarted()).toBe(1));
  await waitFor(() => expect(fixture.listFetching()).toBe(0));

  return canvas;
}

// The list's subscription starts as the list mounts, and rides the read it just made.
export const ReadsTheListOnceWhenItOpens: Story = {
  play: async ({ mount, canvasElement }) => {
    const fixture = liveSessionListFixture();
    await openedList(mount, canvasElement, fixture);

    await expect(fixture.listReads()).toBe(1);
  },
};

// A Session that changes hands the view its Sessions and nothing else: the Agents and the refresh keep their identity, so the rows around it have no reason to draw.
export const AChangedSessionHandsTheViewOnlyItsSessions: Story = {
  play: async ({ mount, canvasElement }) => {
    const fixture = liveSessionListFixture();
    const canvas = await openedList(mount, canvasElement, fixture);
    const [listed] = activeSessions.sessions;

    if (!listed) throw new Error('The fixture lists no Session');

    const title = 'Renamed while the list is open';

    const counts = await renders.during(canvasElement, async () => {
      fixture.sendSession({ ...listed, title });
      await expect(await canvas.findAllByText(title)).not.toHaveLength(0);
    });

    await expect(counts.SessionListView?.changedProps).toEqual(['sessions']);
  },
};

// A restart, here on returning to the foreground, may follow an outage that the Server's replay does not cover, so it reads the list again.
export const ReadsTheListAgainWhenItsSubscriptionRestarts: Story = {
  play: async ({ mount, canvasElement }) => {
    const fixture = liveSessionListFixture();
    const canvas = await openedList(mount, canvasElement, fixture);
    const { body } = canvasElement.ownerDocument;

    fixture.dropListUpdates();
    // The notice that live updates stopped is the only toast this list raises.
    await waitFor(() =>
      expect(body.querySelector('[data-sonner-toast]')).not.toBeNull(),
    );
    fixture.returnToForeground();

    await waitFor(() => expect(fixture.listUpdatesStarted()).toBe(2));
    await waitFor(() => expect(fixture.listReads()).toBe(2));
    await expect(await canvas.findAllByText(firstTitle)).not.toHaveLength(0);
  },
};

// A read kept from the last visit is still fresh, but the list may have changed since, so the first start asks again.
export const ReadsTheListAgainWhenOpenedAgainWithinTheFreshWindow: Story = {
  play: async ({ mount, canvasElement }) => {
    const fixture = liveSessionListFixture();
    const canvas = await openedList(mount, canvasElement, fixture);

    fixture.screen.show(false);
    await waitFor(() =>
      expect(canvas.queryAllByText(firstTitle)).toHaveLength(0),
    );
    fixture.screen.show(true);

    await waitFor(() => expect(fixture.listUpdatesStarted()).toBe(2));
    await waitFor(() => expect(fixture.listReads()).toBe(2));
  },
};

// The Agents are lookups the rows draw with, not part of what the list waits for.
export const DrawsRowsBeforeTheAgentsArriveAndFillsInTheirLogos: Story = {
  play: async ({ mount, canvasElement }) => {
    const fixture = liveSessionListFixture();
    fixture.holdAgents();
    await mount(<LiveSessionListPreview fixture={fixture} />);
    const canvas = within(canvasElement);

    await expect(await canvas.findAllByText(firstTitle)).not.toHaveLength(0);
    await expect(canvas.queryAllByTestId('session-logo')).toHaveLength(0);
    await expect(canvas.queryAllByTestId('icon-agent').length).toBeGreaterThan(
      0,
    );

    fixture.releaseAgents();

    await waitFor(() =>
      expect(canvas.queryAllByTestId('session-logo').length).toBeGreaterThan(0),
    );
  },
};

// A Project added outside the App, by an Agent's `project.add` Operation, the CLI or another App, shows with its Session as soon as the Session arrives, with no visit to Settings.
export const ShowsAProjectAddedElsewhereWithItsSession: Story = {
  play: async ({ mount, canvasElement }) => {
    const fixture = liveSessionListFixture();
    const canvas = await openedList(mount, canvasElement, fixture);
    const [listed] = projectsList;
    const [row] = activeSessions.sessions;

    if (!listed || !row)
      throw new Error('Recorded catalog needs a Project and a Session');

    const project = {
      ...listed,
      id: 'project-added',
      name: 'Added Elsewhere',
      path: '/projects/added',
    };

    fixture.registerProject(project);
    fixture.sendSession({
      ...row,
      sessionId: 'session-in-added-project',
      projectId: project.id,
      cwd: project.path,
      title: 'Work in the added Project',
      createdAt: row.createdAt + 60_000,
    });

    await waitFor(() =>
      expect(canvas.getByText('Added Elsewhere')).toBeVisible(),
    );
    await waitFor(() =>
      expect(canvas.getByText('Work in the added Project')).toBeVisible(),
    );
  },
};

// The App holds a Connection to two Macs (ADR-0022) and reads each one's Sessions once, showing this computer's tab first.
export const ReadsEveryServerAndShowsThisComputerFirst: Story = {
  play: async ({ mount, canvasElement }) => {
    const fixture = twoServerFixture();

    await mount(<TwoServerSessionListPreview fixture={fixture} />);
    const canvas = within(canvasElement);

    await expect(await canvas.findAllByText(firstTitle)).not.toHaveLength(0);
    await waitFor(() => expect(fixture.macMini.listReads()).toBe(1));
    await expect(canvas.queryAllByText(miniSession.title)).toHaveLength(0);
  },
};

// Two Servers with the same Project each list it under their own tab, never merged into one.
export const SameProjectOnTwoPairedServers: Story = {
  play: async ({ mount, canvasElement }) => {
    const fixture = twoServerFixture(true);
    const project = projectsList[0]?.name;

    await mount(<TwoServerSessionListPreview fixture={fixture} pairedPhone />);
    const canvas = within(canvasElement);

    await waitFor(async () => {
      const list = within(canvas.getByTestId('sessions-scroll'));

      await expect(
        list.getByRole('button', {
          name: (name) => name.startsWith(firstTitle),
        }),
      ).toBeVisible();
      await expect(list.getAllByRole('button', { name: project })).toHaveLength(
        1,
      );
    });

    await userEvent.click(
      await canvas.findByRole('tab', { name: /^Mac mini/ }),
    );

    await waitFor(async () => {
      await expect(
        canvas.getByRole('button', { name: new RegExp(miniSession.title) }),
      ).toBeVisible();
      await expect(
        canvas.getAllByRole('button', { name: project }),
      ).toHaveLength(1);
    });
    await expect(fixture.macBookPro.listReads()).toBe(1);
    await expect(fixture.macMini.listReads()).toBe(1);
  },
};

// One list per Server: a Session changing on the Mac mini leaves the MacBook Pro's open list, and every row in it, undrawn.
export const AChangeOnOneServerLeavesTheOtherServersListAlone: Story = {
  play: async ({ mount, canvasElement }) => {
    const fixture = twoServerFixture();

    await mount(
      <Profiler id={renders.id} onRender={renders.onRender}>
        <TwoServerSessionListPreview fixture={fixture} pairedPhone />
      </Profiler>,
    );
    const canvas = within(canvasElement);

    await expect(await canvas.findAllByText(firstTitle)).not.toHaveLength(0);
    await waitFor(() => expect(fixture.macMini.listReads()).toBe(1));
    await waitFor(() => expect(fixture.macMini.listFetching()).toBe(0));

    const counts = await renders.during(canvasElement, async () => {
      fixture.macMini.sendSession({
        ...miniSession,
        title: 'Renamed on the mini',
      });
      // The hidden tab draws nothing, so the rename is seen landing in the cache the lists read.
      await waitFor(() =>
        expect(
          JSON.stringify(fixture.macMini.queryClient.getQueriesData({})),
        ).toContain('Renamed on the mini'),
      );
      await nextFrame();
    });

    const shownListDrew = (counts.SessionListView?.updates ?? []).filter(
      (props) =>
        'serverUnavailable' in props &&
        'sessions' in props &&
        Array.isArray(props.sessions) &&
        props.sessions.some(
          (session: { listedServerId?: string }) =>
            session.listedServerId === 'macbook-pro',
        ),
    );

    await expect(shownListDrew).toHaveLength(0);
    await expect(counts.SessionTreeRow?.updates ?? []).toHaveLength(0);
  },
};

export const ReorderedRowsAskTheirOwnServers: Story = {
  play: async ({ mount, canvasElement }) => {
    await settleLayout('wide');

    const fixture = largeTwoServerFixture();

    await mount(
      <View style={{ height: 300 }}>
        <TwoServerSessionListPreview
          fixture={fixture}
          view={{ group: 'none', status: 'active' }}
        />
      </View>,
    );

    const canvas = within(canvasElement);
    await expectOriginalRow(fixture.macBookPro, 'book-50');
    addNewRows(fixture.macBookPro, 'Book');
    await expect(await canvas.findByText('Book Session 58')).toBeVisible();
    await expectReorderedRows(fixture.macBookPro, 'book');

    const mini = await canvas.findByRole('tab', { name: /^Mac mini/ });

    await userEvent.click(mini);
    await expectOriginalRow(fixture.macMini, 'mini-50');

    addNewRows(fixture.macMini, 'Mini');
    await expect(await canvas.findByText('Mini Session 58')).toBeVisible();
    await expectReorderedRows(fixture.macMini, 'mini');
  },
};

async function expectOriginalRow(
  server: LiveSessionListFixture,
  sessionId: string,
): Promise<void> {
  await waitFor(() =>
    expect(server.rowContexts()).toContainEqual({
      sessionId,
      projectId: projectsList[0]?.id,
    }),
  );
}

async function expectReorderedRows(
  server: LiveSessionListFixture,
  prefix: 'book' | 'mini',
): Promise<void> {
  const projectId = projectsList[0]?.id;

  await waitFor(async () => {
    const rows = server.rowContexts();

    await expect(rows).toContainEqual({ sessionId: `${prefix}-58`, projectId });
    await expect(rows).not.toContainEqual({
      sessionId: `${prefix}-50`,
      projectId,
    });
    await expect(rows.map(({ sessionId }) => sessionId)).toEqual(
      rows.map(() => expect.stringMatching(new RegExp(`^${prefix}-\\d+$`))),
    );
  });
}

// The Mac mini answers nothing; every numbered MacBook Pro Session holds one Plugin item, `#` and its number.
const numberedRowItems = (): Parameters<
  LiveSessionListFixture['sendRowItems']
>[0] =>
  Object.fromEntries(
    Array.from({ length: 50 }, (_, index) => [
      `book-${index + 1}`,
      {
        items: [
          {
            pluginId: 'github',
            item: { text: `#${index + 1}`, tooltip: 'Pull request' },
          },
        ],
        overflow: [],
      },
    ]),
  );

const nextFrame = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()));

// The number in a row's title, read from the title alone so the age beside it is not taken for digits.
const titleNumber = (row: Element): string | undefined =>
  [...row.querySelectorAll('*')]
    .map((element) => /^Book Session (\d+)$/.exec(element.textContent)?.[1])
    .find(Boolean);

// Over the next frames: how many on-screen rows were read, and which drew without the item their Session was answered with.
async function bareRowsOverFrames(
  scroller: HTMLElement,
  frames: number,
): Promise<{ checked: number; bare: string[] }> {
  const bare: string[] = [];
  let checked = 0;

  for (let frame = 0; frame < frames; frame += 1) {
    await nextFrame();

    const view = scroller.getBoundingClientRect();

    for (const row of scroller.querySelectorAll(
      '[data-testid="session-row-surface"]',
    )) {
      const box = row.getBoundingClientRect();
      const number = titleNumber(row);
      const onScreen = box.bottom > view.top && box.top < view.bottom;

      if (!number || !onScreen) continue;

      checked += 1;

      if (!row.textContent.includes(`#${number}`))
        bare.push(`frame ${frame}: Book Session ${number}`);
    }
  }

  return { checked, bare };
}

// A row scrolled back into view draws the Plugin item its Session was already answered with, from its first frame.
export const ScrolledBackRowsKeepTheirPluginItems: Story = {
  play: async ({ mount, canvasElement }) => {
    await settleLayout('wide');

    const fixture = largeTwoServerFixture();
    fixture.macBookPro.sendRowItems(numberedRowItems());

    await mount(
      <View style={{ height: 300 }}>
        <TwoServerSessionListPreview
          fixture={fixture}
          view={{ group: 'none', status: 'active' }}
        />
      </View>,
    );

    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByText('#50')).toBeVisible());

    const scroller = canvas.getByTestId('sessions-scroll');
    scroller.scrollTop = 1200;
    await waitFor(() =>
      expect(
        fixture.macBookPro.rowContexts().map(({ sessionId }) => sessionId),
      ).not.toContain('book-50'),
    );

    scroller.scrollTop = 0;

    const { checked, bare } = await bareRowsOverFrames(scroller, 10);

    await expect(checked).toBeGreaterThan(0);
    await expect(bare).toEqual([]);
  },
};

const selectedAttribute = 'aria-selected';

// The desktop sidebar's default width.
const sidebarWidth = 312;

async function longNameTabs(
  mount: Mount,
  canvasElement: HTMLElement,
  layout: 'phone' | 'wide',
): Promise<{
  tabs: HTMLElement;
  label: HTMLElement;
  canvas: ReturnType<typeof within>;
}> {
  await settleLayout(layout);
  await mount(
    <View
      style={{
        width: layout === 'phone' ? layoutWidths.phone : sidebarWidth,
        height: 700,
      }}
    >
      <TwoServerSessionListPreview
        fixture={twoServerFixture()}
        pairedPhone={layout === 'phone'}
        pairedServerName={longPairedServerName}
        attention="every"
      />
    </View>,
  );

  const canvas = within(canvasElement);

  const tabs = await canvas.findByRole('tablist');

  const paired = await canvas.findByRole('tab', {
    name: `${longPairedServerName}, Connected, Needs attention`,
  });

  const [label] = within(paired).getAllByText(longPairedServerName);

  if (!label) throw new Error('The paired Server tab has no visible label');

  return { tabs, label, canvas };
}

// A phone shows every Server's whole name: the strip grows past the screen and slides left and right instead.
export const ShowsALongServerNameInFullOnAPhone: Story = {
  play: async ({ mount, canvasElement }) => {
    const { tabs, label } = await longNameTabs(mount, canvasElement, 'phone');

    await waitFor(async () => {
      await expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
      await expect(tabs.scrollWidth).toBeGreaterThan(tabs.clientWidth);
    });
  },
};

// The wide sidebar keeps each tab to half its bar, so a long name ends in an ellipsis and every dot stays in the strip.
export const TruncatesALongServerNameInTheWideSidebar: Story = {
  play: async ({ mount, canvasElement }) => {
    const { tabs, label, canvas } = await longNameTabs(
      mount,
      canvasElement,
      'wide',
    );

    // Text that overflows its own box is what the ellipsis hides.
    await waitFor(async () => {
      const strip = tabs.getBoundingClientRect();

      await expect(label.scrollWidth).toBeGreaterThan(label.clientWidth);
      await expect(tabs.scrollWidth).toBeLessThanOrEqual(tabs.clientWidth + 1);
      await expect(label.getBoundingClientRect().right).toBeLessThanOrEqual(
        strip.right,
      );

      for (const dot of canvas.getAllByTestId('server-tab-status')) {
        const box = dot.getBoundingClientRect();

        await expect(box.width).toBeGreaterThan(0);
        await expect(box.left).toBeGreaterThanOrEqual(strip.left);
        await expect(box.right).toBeLessThanOrEqual(strip.right);
      }
    });
  },
};

// Three Servers with whole names overflow a phone's bar, so the strip scrolls to the selected tab.
export const ScrollsTheSelectedServerTabIntoView: Story = {
  play: async ({ mount, canvasElement }) => {
    await settleLayout('phone');
    await mount(
      <View style={{ width: layoutWidths.phone, height: 700 }}>
        <TwoServerSessionListPreview
          fixture={threeServerFixture()}
          pairedPhone
          pairedServerName={longPairedServerName}
        />
      </View>,
    );

    const canvas = within(canvasElement);

    const tabs = await canvas.findByRole('tablist');

    const first = await canvas.findByRole('tab', { name: /^MacBook Pro/ });

    const last = await canvas.findByRole('tab', { name: /^Mac Studio/ });

    await waitFor(() =>
      expect(tabs.scrollWidth).toBeGreaterThan(tabs.clientWidth),
    );
    await expect(tabs.scrollLeft).toBe(0);

    first.focus();
    await userEvent.keyboard('{End}');
    await expect(last).toHaveAttribute(selectedAttribute, 'true');
    await waitFor(async () => {
      await expect(tabs.scrollLeft).toBeGreaterThan(0);
      await expect(last.getBoundingClientRect().right).toBeLessThanOrEqual(
        tabs.getBoundingClientRect().right + 1,
      );
    });

    await userEvent.keyboard('{Home}');
    await expect(first).toHaveAttribute(selectedAttribute, 'true');
    await waitFor(() => expect(tabs.scrollLeft).toBe(0));
  },
};

export const ReportsAttentionInTheServerStatus: Story = {
  play: async ({ mount, canvasElement }) => {
    await mount(
      <TwoServerSessionListPreview
        fixture={twoServerFixture()}
        attention="paired"
      />,
    );

    const canvas = within(canvasElement);

    const paired = await canvas.findByRole('tab', {
      name: 'Mac mini, Connected, Needs attention',
    });

    const local = await canvas.findByRole('tab', {
      name: 'This computer, Connected',
    });

    const tab = within(paired);

    await expect(local).toHaveAttribute(selectedAttribute, 'true');
    await expect(tab.queryAllByTestId('server-tab-attention')).toHaveLength(0);
    await expect(tab.getAllByTestId('server-tab-status')[0]).toBeVisible();
  },
};

export const HidesTabsWithOneServer: Story = {
  play: async ({ mount, canvasElement }) => {
    const canvas = await openedList(
      mount,
      canvasElement,
      liveSessionListFixture(),
    );

    await expect(canvas.queryByRole('tablist')).toBeNull();
  },
};

export const StartsNewSessionOnTheSelectedServer: Story = {
  play: async ({ mount, canvasElement }) => {
    const calls: string[] = [];
    const openNewSession = 'open New Session';

    await mount(
      <TwoServerSessionListPreview
        fixture={twoServerFixture()}
        look={(id) => calls.push(id)}
        navigate={() => calls.push(openNewSession)}
      />,
    );
    const canvas = within(canvasElement);

    const newSession = await canvas.findByRole('button', {
      name: 'New Session',
    });

    // This computer's tab is open first, and the App already looks at it.
    await userEvent.click(newSession);
    await expect(calls).toEqual([openNewSession]);
    calls.length = 0;

    await userEvent.click(
      await canvas.findByRole('tab', { name: /^Mac mini/ }),
    );
    await expect(calls).toEqual([]);
    await userEvent.click(newSession);
    await expect(calls).toEqual(['mac-mini', openNewSession]);
  },
};

export const FiltersSessionsByServer: Story = {
  play: async ({ mount, canvasElement }) => {
    await mount(<TwoServerSessionListPreview fixture={twoServerFixture()} />);
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('tab', { name: /^All$/ })).toBeNull();
    const mini = await canvas.findByRole('tab', { name: /^Mac mini/ });
    const local = await canvas.findByRole('tab', { name: /^This computer/ });

    const [localRow] = await canvas.findAllByRole('button', {
      name: (name) => name.startsWith(firstTitle),
    });

    if (!localRow) throw new Error('Recorded catalog needs a local Session');

    // Each Server has one tab and the list opens on this computer's.
    await expect(local).toHaveAttribute(selectedAttribute, 'true');
    await expect(within(localRow).queryByText('MacBook Pro')).toBeNull();
    await expect(localRow).not.toHaveAccessibleName(/MacBook Pro/);
    await expect(
      canvas.queryByRole('tab', { name: /^MacBook Pro/ }),
    ).toBeNull();
    await expect(
      canvas.queryByRole('button', { name: new RegExp(miniSession.title) }),
    ).toBeNull();

    await userEvent.click(mini);
    await expect(mini).toHaveAttribute(selectedAttribute, 'true');

    const remoteRow = await canvas.findByRole('button', {
      name: new RegExp(miniSession.title),
    });

    await expect(remoteRow).toBeVisible();
    await expect(within(remoteRow).queryByText('Mac mini')).toBeNull();
    await waitFor(() =>
      expect(
        canvas.queryAllByRole('button', { name: new RegExp(firstTitle) }),
      ).toHaveLength(0),
    );

    await userEvent.click(local);
    await expect(local).toHaveAttribute(selectedAttribute, 'true');
    await expect(
      await canvas.findAllByRole('button', { name: new RegExp(firstTitle) }),
    ).not.toHaveLength(0);
    await waitFor(() =>
      expect(
        canvas.queryByRole('button', { name: new RegExp(miniSession.title) }),
      ).toBeNull(),
    );

    await userEvent.keyboard('{End}');
    await expect(mini).toHaveFocus();
    await expect(mini).toHaveAttribute(selectedAttribute, 'true');

    await userEvent.keyboard('{Home}');
    await expect(local).toHaveFocus();
    await expect(local).toHaveAttribute(selectedAttribute, 'true');
    await expect(
      await canvas.findAllByRole('button', { name: new RegExp(firstTitle) }),
    ).not.toHaveLength(0);
  },
};

export const ShowsMergedPullRequestAttachedWhilePairedServerIsOpen: Story = {
  play: async ({ mount, canvasElement }) => {
    await settleLayout('wide');

    const fixture = twoServerFixture(true);
    await mount(
      <View style={{ width: 500, height: 700 }}>
        <TwoServerSessionListPreview fixture={fixture} />
      </View>,
    );
    const canvas = within(canvasElement);
    const mini = await canvas.findByRole('tab', { name: /^Mac mini/ });
    const local = await canvas.findByRole('tab', { name: /^This computer/ });
    const number = `#${2980}`;
    const remoteSession = { name: new RegExp(miniSession.title) };

    const pane = (): ReturnType<typeof within> =>
      within(canvas.getByRole('tabpanel'));

    const remoteRow = (): ReturnType<typeof within> => {
      const surface = pane()
        .getByRole('button', remoteSession)
        .closest('[data-testid="session-row-surface"]');

      if (!(surface instanceof HTMLElement))
        throw new Error('The paired Session row has no surface');

      return within(surface);
    };

    await userEvent.click(mini);
    await expect(
      await canvas.findByRole('button', {
        name: new RegExp(miniSession.title),
      }),
    ).toBeVisible();
    await expectOriginalRow(fixture.macMini, miniSession.sessionId);
    await expect(remoteRow().queryByText(number)).toBeNull();

    const [listedLocally] = activeSessions.sessions;

    if (!listedLocally) throw new Error('The fixture lists no local Session');

    const title = 'New row on the inactive Server';
    fixture.macBookPro.sendSession({
      ...listedLocally,
      title,
      sessionId: 'inactive-new-row',
      activityAt: listedLocally.activityAt + 60_000,
    });
    await canvas.findByText(title);
    // Let the inactive List's changed viewability pass through the row-read debounce.
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expectOriginalRow(fixture.macMini, miniSession.sessionId);

    fixture.macMini.sendRowItems({
      [miniSession.sessionId]: {
        items: [
          {
            pluginId: 'github',
            item: {
              text: number,
              tone: 'done',
              tooltip: 'Keep Sessions Server tabs below the iOS title · Merged',
              change: { stage: 'merged' },
            },
          },
        ],
        overflow: [],
      },
    });

    await waitFor(() => expect(remoteRow().getByText(number)).toBeVisible());
    await userEvent.click(local);
    await expect(local).toHaveAttribute(selectedAttribute, 'true');
    await waitFor(() => expect(pane().queryByText(number)).toBeNull());
    await userEvent.click(mini);
    await expect(mini).toHaveAttribute(selectedAttribute, 'true');
    await waitFor(() => expect(remoteRow().getByText(number)).toBeVisible());
  },
};

// A Session page draws its Started Sessions' rows from the list's own live updates: opening one starts no second subscription, which the Server would answer by sending every listed Session again.
export const ASessionPageOpensNoSecondListSubscription: Story = {
  play: async ({ mount, canvasElement }) => {
    const fixture = liveSessionListFixture();

    await mount(
      <LiveSessionListPreview fixture={fixture}>
        <FeedSessionRowProvider onOpenPluginPage={() => {}}>
          {null}
        </FeedSessionRowProvider>
      </LiveSessionListPreview>,
    );

    const canvas = within(canvasElement);

    await expect(await canvas.findAllByText(firstTitle)).not.toHaveLength(0);
    await waitFor(() =>
      expect(fixture.listUpdatesStarted()).toBeGreaterThan(0),
    );
    await waitFor(() => expect(fixture.listFetching()).toBe(0));
    await expect(fixture.listUpdatesStarted()).toBe(1);
  },
};
