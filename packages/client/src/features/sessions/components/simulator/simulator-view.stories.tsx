import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { fn } from 'storybook/test';
import type { SessionSimulator } from './simulator-types';
import { SimulatorView } from './simulator-view';
import {
  AppScreen,
  agentDriving,
  notStarted,
  oneApp,
  onPeach,
  poolLeases,
  installedBuild,
  metroFailed,
  metroStopped,
  liveMetroStopped,
  liveMetroCrashed,
  personInControl,
  reconnecting,
  reconnectingLong,
  startingCached,
  startingNative,
  tablet,
  waitingAtCap,
} from './simulator-view-fixtures';

type Props = { simulator: SessionSimulator; compact?: boolean };

// The Inspector's width on a wide window, the full width on a phone.
function Frame({ simulator, compact }: Props): ReactElement {
  return (
    <View
      className={`h-160 bg-card ${compact ? 'w-97.5' : 'w-frame-inspector'}`}
    >
      <SimulatorView simulator={simulator} compact={compact} />
    </View>
  );
}

const simulator = {
  status: agentDriving,
  onOpen: fn(),
  onStart: fn(),
  onSelect: fn(),
  onPlay: fn(),
  onShutdown: fn(),
  onTakeControl: fn(),
  onHandBack: fn(),
  onType: fn(),
  onHome: fn(),
  onOpenTerminal: fn(),
  onReconnect: fn(),
  onRebuildNative: fn(),
  onUseBackend: fn(),
  renderScreen: (): ReactElement => <AppScreen />,
} satisfies SessionSimulator;

const meta = {
  title: 'Sessions/SimulatorView',
  component: SimulatorView,
  render: Frame,
  args: { simulator },
  argTypes: {
    simulator: { control: false },
    compact: { control: 'boolean' },
  },
} satisfies Meta<typeof SimulatorView>;

export default meta;

type Story = StoryObj<typeof meta>;

const withStatus = (status: SessionSimulator['status']): Story['args'] => ({
  simulator: { ...simulator, status },
});

export const AgentDriving: Story = {};

export const PersonInControl: Story = {
  args: withStatus(personInControl),
};

export const InstalledBuild: Story = {
  args: withStatus(installedBuild),
};

export const PoolLeases: Story = { args: withStatus(poolLeases) };

// A wide window's Inspector dragged wide: the device fills the pane.
function WideFrame({ simulator }: Props): ReactElement {
  return (
    <View className="h-200 w-185 bg-card">
      <SimulatorView simulator={simulator} />
    </View>
  );
}

export const WideInspectorPoolLeases: Story = {
  args: withStatus(poolLeases),
  render: WideFrame,
};

export const WideInspectorTablet: Story = {
  args: withStatus(tablet),
  render: WideFrame,
};

export const OnPeach: Story = { args: withStatus(onPeach) };

export const Tablet: Story = { args: withStatus(tablet) };

export const LoadingFrame: Story = {
  args: { simulator: { ...simulator, skin: { kind: 'loading' } } },
};

export const TabletLoadingFrame: Story = {
  args: {
    simulator: { ...simulator, status: tablet, skin: { kind: 'loading' } },
  },
};

export const Starting: Story = { args: withStatus(startingNative) };

export const StartingCached: Story = { args: withStatus(startingCached) };

export const Failed: Story = { args: withStatus(metroFailed) };

export const Reconnecting: Story = { args: withStatus(reconnecting) };

export const ReconnectingLong: Story = {
  args: withStatus(reconnectingLong),
};

export const OneApp: Story = { args: withStatus(oneApp) };

export const MetroStopped: Story = { args: withStatus(metroStopped) };

export const LiveMetroStopped: Story = {
  args: { simulator: { ...simulator, ...liveMetroStopped } },
};

export const LiveMetroCrashed: Story = {
  args: { simulator: { ...simulator, ...liveMetroCrashed } },
};

export const PhonePoolLeases: Story = {
  args: { compact: true, ...withStatus(poolLeases) },
};

export const PhoneAgentDriving: Story = { args: { compact: true } };

export const PhonePersonInControl: Story = {
  args: { compact: true, ...withStatus(personInControl) },
};

export const PhoneStarting: Story = {
  args: { compact: true, ...withStatus(startingNative) },
};

export const PhoneFailed: Story = {
  args: { compact: true, ...withStatus(metroFailed) },
};

export const PhoneReconnecting: Story = {
  args: { compact: true, ...withStatus(reconnecting) },
};

export const WaitingAtCap: Story = { args: withStatus(waitingAtCap) };

export const PhoneWaitingAtCap: Story = {
  args: { compact: true, ...withStatus(waitingAtCap) },
};

export const NotStarted: Story = { args: withStatus(notStarted) };
