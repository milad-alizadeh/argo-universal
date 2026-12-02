import type { SimulatorPhase } from '@repo/contracts';
import type { ReactElement, ReactNode } from 'react';
import { View } from 'react-native';
import {
  MetroStopped,
  StartupFailure,
  StartupSteps,
} from './simulator-stage-states';
import type { SessionSimulator } from './simulator-types';

// The device's bezel: an iPhone is tall, an iPad a thin-bezel tablet.
const bezel = {
  iphone: 'aspect-[1206/2622] rounded-[44px] border-[6px]',
  ipad: 'aspect-[3/4] rounded-[24px] border-[10px]',
} as const;

// The card on the dark screen while the app has no picture to show.
function Message({
  simulator,
  phase,
}: {
  simulator: SessionSimulator;
  phase: SimulatorPhase;
}): ReactElement | null {
  const { status, onOpenTerminal, onSelect } = simulator;

  switch (phase.kind) {
    case 'starting':
      return <StartupSteps steps={phase.steps} now={simulator.now} />;
    case 'failed':
      return (
        <StartupFailure
          {...phase}
          onOpenTerminal={onOpenTerminal}
          onTryAgain={() => status.selected && onSelect(status.selected)}
        />
      );
    case 'metro-stopped':
      return <MetroStopped runName={phase.runName} />;
    default:
      return null;
  }
}

const hasPicture = (phase: SimulatorPhase | null): boolean =>
  phase?.kind === 'live' || phase?.kind === 'reconnecting';

// A phone shows a dark message full-bleed; a picture keeps its device frame.
function Screen({
  simulator,
  compact,
}: {
  simulator: SessionSimulator;
  compact?: boolean;
}): ReactNode {
  const { phase } = simulator.status;

  if (hasPicture(phase))
    return simulator.renderScreen();

  return (
    <View
      className={`flex-1 items-center justify-center bg-neutral-900 ${compact ? '' : 'rounded-[38px]'}`}
    >
      {phase && <Message simulator={simulator} phase={phase} />}
    </View>
  );
}

// The open device: a frame round the live picture, or a dark one while it starts, fails or waits for Metro.
export function SimulatorStage({
  simulator,
  compact,
}: {
  simulator: SessionSimulator;
  compact?: boolean;
}): ReactElement {
  const { status } = simulator;
  const open = status.devices.find(({ udid }) => udid === status.selected);
  const fullBleed = compact && !hasPicture(status.phase);

  if (fullBleed)
    return (
      <View className="min-h-0 flex-1">
        <Screen simulator={simulator} compact />
      </View>
    );

  return (
    <View className="min-h-0 flex-1 items-center px-4 pb-4">
      <View
        className={`max-h-full w-full max-w-[300px] overflow-hidden border-foreground bg-neutral-900 ${bezel[open?.family ?? 'iphone']}`}
        accessibilityLabel={open ? `${open.name} screen` : 'Simulator screen'}
      >
        <Screen simulator={simulator} />
      </View>
    </View>
  );
}
