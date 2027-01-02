import type { SimulatorSkin, SimulatorStatus } from '@repo/contracts';
import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { useState, type ReactElement } from 'react';
import { Pressable, Text, View } from 'react-native';
import { expect, fn, screen, waitFor, within } from 'storybook/test';
import type { SessionSimulator, Size } from './simulator-types';
import { SimulatorView } from './simulator-view';
import {
  AppScreen,
  agentDriving,
  buildFailed,
  leaseRefused,
  notStarted,
  oneApp,
  onPeach,
  metroFailed,
  outsideSimulators,
  personInControl,
  poolLeases,
  placeholderSkin,
  placeholderTabletSkin,
  reconnectingLong,
  startingNative,
  tablet,
  liveMetroStopped,
  liveOpeningApp,
  waitingAtCap,
} from './simulator-view-fixtures';

const simulator = {
  status: agentDriving,
  onOpen: fn(),
  onStart: fn(),
  onSelect: fn(),
  onPlay: fn(),
  onShutdown: fn(),
  onTakeControl: fn(),
  onHandBack: fn(),
  onUseBackend: fn(),
  onType: fn(),
  onHome: fn(),
  onOpenTerminal: fn(),
  onReconnect: fn(),
  onRebuildNative: fn(),
  renderScreen: (): ReactElement => <AppScreen />,
} satisfies SessionSimulator;

const meta = {
  title: 'Tests/Sessions/SimulatorView',
  component: SimulatorView,
  args: { simulator },
  // A pane of the Inspector's size, as the Simulator has in the app.
  decorators: [
    (Story): ReactElement => (
      <View className="h-160 w-frame-inspector">
        <Story />
      </View>
    ),
  ],
} satisfies Meta<typeof SimulatorView>;

export default meta;

type Story = StoryObj<typeof meta>;

const screenTitle = 'Find quiet trails near you';

const deviceActionsLabel = 'Device actions';

const frameLabel = 'Checkout QA screen';

const heldSessionTitle = 'Fix onboarding carousel dots';

// The frame appears after the pane is measured; its contents lay out a few frames later.
const layoutSettleMs = 300;

export const ShowsOnlyTheCurrentStartupStage: Story = {
  args: { simulator: { ...simulator, status: startingNative } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Building native')).toBeVisible();
    await expect(canvas.queryByText('Booting device')).toBeNull();
    await expect(canvas.queryByText('Starting Metro')).toBeNull();
    await expect(canvas.queryByText('Loading JavaScript')).toBeNull();
  },
};

export const ShowsTheDeviceWhileTheAppOpens: Story = {
  args: { simulator: { ...simulator, status: liveOpeningApp } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(screenTitle)).toBeVisible();
    await expect(canvas.queryByRole('progressbar')).toBeNull();
  },
};

const startMetro = fn();

export const StartsMetroFromBelowTheLiveDevice: Story = {
  args: {
    simulator: {
      ...simulator,
      ...liveMetroStopped,
      metroRun: { ...liveMetroStopped.metroRun, onStart: startMetro },
    },
  },
  play: async ({ canvas, userEvent }) => {
    const frame = await canvas.findByLabelText(frameLabel);
    await settleLayout(layoutSettleMs);
    const start = canvas.getByRole('button', { name: 'Start Run' });
    await expect(start.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      frame.getBoundingClientRect().bottom,
    );
    await userEvent.click(start);
    await expect(startMetro).toHaveBeenCalledTimes(1);
    await expect(canvas.getByText(screenTitle)).toBeVisible();
  },
};

export const NamesTheSimulatorModelAndIOSVersionInThePicker: Story = {
  play: async ({ canvas, userEvent }) => {
    const picker = canvas.getByRole('button', { name: /^Device$/u });
    const customTitle = 'Checkout QA · iPhone 17 Pro · iOS 27.2';

    await expect(picker).toHaveTextContent(customTitle);
    await userEvent.click(picker);

    const device = await screen.findByRole('menuitemradio', {
      name: 'iPhone 17 · iOS 27.1',
    });

    await settleOverlays(device);
    await expect(device).toBeVisible();
    await expect(
      screen.getByRole('menuitemradio', { name: customTitle, checked: true }),
    ).toBeVisible();
  },
};

// Opens the Device menu and returns its rows in the order they are drawn.
async function openDeviceRows(
  canvas: Parameters<NonNullable<Story['play']>>[0]['canvas'],
  userEvent: Parameters<NonNullable<Story['play']>>[0]['userEvent'],
): Promise<HTMLElement[]> {
  await userEvent.click(canvas.getByRole('button', { name: /^Device$/u }));
  await settleOverlays(
    await screen.findByRole('menuitemradio', { checked: true }),
  );

  return screen.getAllByRole('menuitemradio');
}

const mark = (row: HTMLElement): string => row.textContent ?? '';

// The row at an index, which the fixture guarantees.
function at<Item>(items: readonly Item[], index: number): Item {
  const item = items[index];

  if (item === undefined)
    throw new Error(`Recorded catalog needs row ${index}`);

  return item;
}

const poolPlay: Story['play'] = async ({ canvas, userEvent }) => {
  const rows = await openDeviceRows(canvas, userEvent);
  const mine = at(rows, 0);
  const tops = rows.map((row) => row.getBoundingClientRect().top);

  // This Checkout's device first, then another Checkout's, then the devices nobody holds.
  await expect(mark(mine)).toContain(heldSessionTitle);
  await expect(mark(at(rows, 1))).toContain('Add Android Maestro flow');
  await expect(tops).toEqual([...tops].sort((a, b) => a - b));
  await expect(mark(at(rows, rows.length - 1))).toContain(
    'iPhone 17 · iOS 27.1',
  );

  // One hairline between the held devices and the rest.
  const separators = screen.getAllByRole('separator');
  await expect(separators).toHaveLength(1);
  await expect(at(separators, 0).getBoundingClientRect().top).toBeGreaterThan(
    at(rows, 2).getBoundingClientRect().top,
  );

  // Every row stays inside the menu and its text is cut or wrapped, not pushed out.
  const menu = screen.getByRole('menu').getBoundingClientRect();
  await expect(menu.left).toBeGreaterThanOrEqual(0);
  await expect(menu.right).toBeLessThanOrEqual(window.innerWidth);

  for (const row of rows) {
    const box = row.getBoundingClientRect();
    await expect(box.left).toBeGreaterThanOrEqual(menu.left);
    await expect(box.right).toBeLessThanOrEqual(menu.right);
    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
  }

  // A held row is two lines of text: its detail sits under its title.
  const title = within(mine).getByText(heldSessionTitle);
  const detail = within(mine).getByText(/^In use now · /u);
  await expect(detail.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    title.getBoundingClientRect().bottom,
  );
};

export const MarksWhoHoldsEachPoolDevice: Story = {
  args: { simulator: { ...simulator, status: poolLeases } },
  play: poolPlay,
};

export const KeepsPoolDeviceRowsInsideTheMenuOnAPhone: Story = {
  args: { compact: true, simulator: { ...simulator, status: poolLeases } },
  play: async (context) => {
    await settleLayout(300);
    await poolPlay?.(context);
  },
};

// The chip names the open device exactly as its checked row does, a held one included.
export const NamesTheOpenPoolDeviceAsItsCheckedRow: Story = {
  args: { simulator: { ...simulator, status: poolLeases } },
  play: async ({ canvas, userEvent }) => {
    const picker = canvas.getByRole('button', { name: /^Device$/u });

    await userEvent.click(picker);

    const checked = await screen.findByRole('menuitemradio', {
      checked: true,
    });

    const title = within(checked).getByText(heldSessionTitle);

    await expect(picker).toHaveTextContent(title.textContent ?? '');
  },
};

// Pane sizes: one narrow and tall, so the width runs out first; one wide and short, so the height does.
const tallPane = { width: 480, height: 1400 };

const widePane = { width: 1400, height: 600 };

// A pixel of rounding either way.
const edge = 1;

// The fixture's open device is an iPhone, drawn at an iPhone screen's width to height.
const iphoneRatio = 1206 / 2622;

const ratioDigits = 2;

const inPane =
  (pane: Size) =>
  (Story: () => ReactElement): ReactElement => (
    <View testID="pane" style={pane}>
      <Story />
    </View>
  );

// Whatever the pane's shape, the device stays inside it at the device's own ratio.
const staysInsideThePane: Story['play'] = async ({ canvas }) => {
  const frame = await canvas.findByLabelText(frameLabel);
  await settleLayout(layoutSettleMs);

  const box = frame.getBoundingClientRect();
  const pane = canvas.getByTestId('pane').getBoundingClientRect();

  await expect(box.left).toBeGreaterThanOrEqual(pane.left - edge);
  await expect(box.right).toBeLessThanOrEqual(pane.right + edge);
  await expect(box.top).toBeGreaterThanOrEqual(pane.top - edge);
  await expect(box.bottom).toBeLessThanOrEqual(pane.bottom + edge);
  await expect(box.width / box.height).toBeCloseTo(iphoneRatio, ratioDigits);
};

export const KeepsTheDeviceInsideATallPane: Story = {
  decorators: [inPane(tallPane)],
  play: staysInsideThePane,
};

export const KeepsTheDeviceInsideAWidePane: Story = {
  decorators: [inPane(widePane)],
  play: staysInsideThePane,
};

export const TakesControlFromTheHeader: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Take control' }));
    await expect(args.simulator.onTakeControl).toHaveBeenCalledTimes(1);
    await expect(args.simulator.onHandBack).not.toHaveBeenCalled();
  },
};

export const HandsBackToTheAgent: Story = {
  args: {
    simulator: {
      ...simulator,
      status: { ...liveOpeningApp, control: personInControl.control },
    },
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.queryByRole('button', { name: 'Take control' }),
    ).toBeNull();
    await userEvent.click(
      canvas.getByRole('button', { name: deviceActionsLabel }),
    );

    const handBack = await screen.findByRole('menuitem', {
      name: 'Hand back to Agent',
    });

    await settleOverlays(handBack);
    await userEvent.click(handBack);
    await expect(args.simulator.onHandBack).toHaveBeenCalledTimes(1);
  },
};

export const FailureOffersTheRunsTerminalOnceAndATry: Story = {
  args: { simulator: { ...simulator, status: metroFailed } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Open Terminal' }),
    );
    await expect(args.simulator.onOpenTerminal).toHaveBeenCalledWith('expo');

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.simulator.onPlay).toHaveBeenCalledTimes(1);
  },
};

export const RetriesOnlyAfterAWhile: Story = {
  args: { simulator: { ...simulator, status: reconnectingLong } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Retry' }));
    await expect(args.simulator.onSelect).toHaveBeenCalledWith(
      agentDriving.selected,
    );
  },
};

export const ShutsTheDeviceDownFromItsOwnMenu: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: deviceActionsLabel }),
    );

    const shutdown = await screen.findByRole('menuitem', {
      name: 'Shut down device',
    });

    await settleOverlays(shutdown);
    await userEvent.click(shutdown);
    await expect(args.simulator.onShutdown).toHaveBeenCalledWith(
      agentDriving.selected,
    );
    await expect(args.simulator.onSelect).not.toHaveBeenCalled();
  },
};

// The device a person's own tool booted: the picker says so, and only the picker's rows say it.
export const SaysWhichSimulatorsWereBootedOutsideArgo: Story = {
  args: { simulator: { ...simulator, status: outsideSimulators } },
  play: async ({ canvas, userEvent }) => {
    const rows = await openDeviceRows(canvas, userEvent);

    const outside = rows.filter((row) =>
      mark(row).includes('Booted outside Argo'),
    );

    await expect(outside.map(mark).join(' ')).toContain('Silverstone');
    await expect(outside).toHaveLength(3);
    await expect(mark(at(rows, 0))).not.toContain('Booted outside Argo');
  },
};

// Argo never shuts an Outside Simulator down itself, so the menu offers one row per device and the person presses it.
export const OffersToShutDownEachOutsideSimulator: Story = {
  args: { simulator: { ...simulator, status: outsideSimulators } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: deviceActionsLabel }),
    );

    const shutdown = await screen.findByRole('menuitem', {
      name: 'Shut down Silverstone',
    });

    await settleOverlays(shutdown);
    await expect(
      screen.getByRole('menuitem', { name: 'Shut down Baku · spare' }),
    ).toBeVisible();
    await expect(
      screen.getByRole('menuitem', { name: 'Shut down Zandvoort · spare' }),
    ).toBeVisible();
    await expect(
      screen.queryByRole('menuitem', { name: /^Shut down Argo Pool/u }),
    ).toBeNull();

    await userEvent.click(shutdown);
    await expect(args.simulator.onShutdown).toHaveBeenCalledWith(
      'outside-Silverstone',
    );
  },
};

export const RunsTheOnlyAppWithoutAChooser: Story = {
  args: { simulator: { ...simulator, status: oneApp } },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.queryByRole('radiogroup')).not.toBeInTheDocument();
    await userEvent.click(await canvas.findByRole('button', { name: 'Run' }));
    await expect(args.simulator.onPlay).toHaveBeenCalledTimes(1);
  },
};

export const RebuildsNativeFromTheDeviceMenu: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: deviceActionsLabel }),
    );

    const rebuild = await screen.findByRole('menuitem', {
      name: 'Rebuild native',
    });

    await settleOverlays(rebuild);
    await userEvent.click(rebuild);
    await expect(args.simulator.onRebuildNative).toHaveBeenCalledTimes(1);
  },
};

export const TryAgainAfterABuildFailureBuildsAgain: Story = {
  args: { simulator: { ...simulator, status: buildFailed } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Try again' }),
    );
    await expect(args.simulator.onRebuildNative).toHaveBeenCalledTimes(1);
    await expect(args.simulator.onPlay).not.toHaveBeenCalled();
  },
};

export const DrawsTheLiveScreenInsideTheSkinsScreen: Story = {
  args: {
    simulator: { ...simulator, skin: { kind: 'ready', skin: placeholderSkin } },
  },
  play: async ({ canvas }) => {
    const frame = await canvas.findByLabelText(frameLabel);
    await settleLayout(layoutSettleMs);
    const content = canvas.getByText(screenTitle);
    const box = frame.getBoundingClientRect();
    const inner = content.getBoundingClientRect();
    const scale = box.width / placeholderSkin.width;
    const { screen: hole } = placeholderSkin;

    await expect(inner.left).toBeGreaterThanOrEqual(
      box.left + hole.x * scale - 1,
    );
    await expect(inner.right).toBeLessThanOrEqual(
      box.left + (hole.x + hole.width) * scale + 1,
    );
    await expect(inner.top).toBeGreaterThanOrEqual(
      box.top + hole.y * scale - 1,
    );
    await expect(inner.bottom).toBeLessThanOrEqual(
      box.top + (hole.y + hole.height) * scale + 1,
    );
  },
};

function transitionSkin(
  loaded: boolean,
  loadedSkin?: SimulatorSkin,
): SessionSimulator['skin'] {
  if (!loaded) return loadedSkin ? { kind: 'loading' } : undefined;

  return loadedSkin ? { kind: 'ready', skin: loadedSkin } : { kind: 'none' };
}

// Drives a loading-to-loaded transition in one mount so the test can compare the frame box before and after.
function LoadingTransition({
  initialStatus,
  loadedStatus,
  loadedSkin,
  compact,
}: {
  initialStatus: SimulatorStatus;
  loadedStatus: SimulatorStatus;
  loadedSkin?: SimulatorSkin;
  compact?: boolean;
}): ReactElement {
  const [loaded, setLoaded] = useState(false);

  return (
    <View className="flex-1">
      <Pressable accessibilityRole="button" onPress={() => setLoaded(true)}>
        <Text>Finish loading</Text>
      </Pressable>
      <SimulatorView
        compact={compact}
        simulator={{
          ...simulator,
          status: loaded ? loadedStatus : initialStatus,
          skin: transitionSkin(loaded, loadedSkin),
        }}
      />
    </View>
  );
}

async function assertLoadsWithoutShift(
  canvas: Parameters<NonNullable<Story['play']>>[0]['canvas'],
  userEvent: Parameters<NonNullable<Story['play']>>[0]['userEvent'],
  labels: {
    loadingFrame: string;
    loadedFrame?: string;
    spinner: string;
  },
): Promise<void> {
  const frame = await canvas.findByLabelText(labels.loadingFrame);
  await settleLayout(layoutSettleMs);

  await expect(
    canvas.getByRole('progressbar', { name: labels.spinner }),
  ).toBeVisible();
  await expect(canvas.queryByText(screenTitle)).toBeNull();

  const loadingBox = frame.getBoundingClientRect();

  await userEvent.click(canvas.getByRole('button', { name: 'Finish loading' }));

  await waitFor(() => expect(canvas.getByText(screenTitle)).toBeVisible());
  await waitFor(() => expect(canvas.queryByRole('progressbar')).toBeNull());
  await settleLayout(layoutSettleMs);

  const loadedBox = canvas
    .getByLabelText(labels.loadedFrame ?? labels.loadingFrame)
    .getBoundingClientRect();

  await expect(Math.abs(loadedBox.left - loadingBox.left)).toBeLessThanOrEqual(
    edge,
  );
  await expect(Math.abs(loadedBox.top - loadingBox.top)).toBeLessThanOrEqual(
    edge,
  );
  await expect(
    Math.abs(loadedBox.width - loadingBox.width),
  ).toBeLessThanOrEqual(edge);
  await expect(
    Math.abs(loadedBox.height - loadingBox.height),
  ).toBeLessThanOrEqual(edge);
}

export const HoldsThePhoneFramesPlaceWhileLoading: Story = {
  render: (): ReactElement => (
    <LoadingTransition
      initialStatus={agentDriving}
      loadedStatus={agentDriving}
      loadedSkin={placeholderSkin}
    />
  ),
  play: ({ canvas, userEvent }) =>
    assertLoadsWithoutShift(canvas, userEvent, {
      loadingFrame: frameLabel,
      spinner: 'Loading Checkout QA',
    }),
};

export const HoldsTheTabletFramesPlaceWhileLoading: Story = {
  render: (): ReactElement => (
    <LoadingTransition
      initialStatus={tablet}
      loadedStatus={tablet}
      loadedSkin={placeholderTabletSkin}
    />
  ),
  play: ({ canvas, userEvent }) =>
    assertLoadsWithoutShift(canvas, userEvent, {
      loadingFrame: 'iPad Pro 13-inch screen',
      spinner: 'Loading iPad Pro 13-inch',
    }),
};

const startLabel = 'Start Simulator';

// Nothing open, with a device this Checkout leases, as after a Server restart: the view reopens it.
const openingEmpty: SimulatorStatus = {
  ...agentDriving,
  devices: poolLeases.devices,
  selected: null,
  phase: null,
};

export const ReopensTheDeviceThisCheckoutLeases: Story = {
  args: { simulator: { ...simulator, status: openingEmpty } },
  play: async ({ args, canvas }) => {
    await waitFor(() => expect(args.simulator.onOpen).toHaveBeenCalledOnce());
    await expect(canvas.queryByRole('button', { name: startLabel })).toBeNull();
  },
};

// Opening the view never lends a device by itself; the person's Start does.
export const StartsASimulatorOnlyWhenAsked: Story = {
  args: { simulator: { ...simulator, status: notStarted } },
  play: async ({ args, canvas, userEvent }) => {
    const start = await canvas.findByRole('button', { name: startLabel });
    await expect(args.simulator.onOpen).not.toHaveBeenCalled();
    await expect(canvas.queryByRole('progressbar')).toBeNull();

    await userEvent.click(start);
    await expect(args.simulator.onStart).toHaveBeenCalledOnce();
  },
};

const outsideName = 'Silverstone';

// Who holds each Simulator at the cap is named on the device, and every line stays on its screen.
export const NamesWhatHoldsTheMacAtItsCap: Story = {
  args: { simulator: { ...simulator, status: waitingAtCap } },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('progressbar', {
        name: 'Waiting for a free Simulator',
      }),
    ).toBeVisible();
    await expect(canvas.queryByText('Booting device')).toBeNull();

    const screenBox = canvas
      .getByLabelText('Simulator screen')
      .getBoundingClientRect();

    const lines = within(canvas.getByRole('list')).getAllByText(/./u);
    const named = lines.map((line) => line.textContent).join(' ');
    await expect(named).toContain(outsideName);
    await expect(named).toContain('Add Android Maestro flow');

    for (const line of lines) {
      const box = line.getBoundingClientRect();
      await expect(box.left).toBeGreaterThanOrEqual(screenBox.left);
      await expect(box.right).toBeLessThanOrEqual(screenBox.right);
    }
  },
};

export const TryAgainAfterARefusedLeaseAsksAgain: Story = {
  args: { simulator: { ...simulator, status: leaseRefused } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Try again' }),
    );
    await expect(args.simulator.onStart).toHaveBeenCalledOnce();
    await expect(args.simulator.onSelect).not.toHaveBeenCalled();
  },
};

export const ShowsAPlainLoadingStateOnCompactBeforeADeviceOpens: Story = {
  render: (): ReactElement => (
    <LoadingTransition
      initialStatus={openingEmpty}
      loadedStatus={agentDriving}
      compact
    />
  ),
  play: ({ canvas, userEvent }) =>
    assertLoadsWithoutShift(canvas, userEvent, {
      loadingFrame: 'Simulator screen',
      loadedFrame: frameLabel,
      spinner: 'Loading Simulator',
    }),
};

export const MovesTheCheckoutToTheOtherBackend: Story = {
  args: { simulator: { ...simulator, status: onPeach } },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Device$/u }));

    const apple = await screen.findByRole('menuitemradio', {
      name: 'Apple Simulator',
      checked: false,
    });

    await settleOverlays(apple);
    await expect(
      screen.getByRole('menuitemradio', { name: 'Peach', checked: true }),
    ).toBeVisible();
    await userEvent.click(apple);
    await expect(args.simulator.onUseBackend).toHaveBeenCalledWith('apple');
  },
};
