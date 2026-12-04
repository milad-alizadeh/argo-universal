import type { SimulatorPhase } from '@repo/contracts';
import type { ReactElement, ReactNode } from 'react';
import { View } from 'react-native';
import { AppChooser } from './simulator-chooser';
import { SimulatorSkinFrame } from './simulator-skin-frame';
import {
  MetroStopped,
  StartupFailure,
  StartupStatus,
} from './simulator-stage-states';
import type { SessionSimulator } from './simulator-types';

// An iPhone is tall, an iPad a thin-bezel tablet. The aspect is the device's own screen ratio.
const iphoneWidth = 1206;

const iphoneHeight = 2622;

const ipadWidth = 3;

const ipadHeight = 4;

const iphoneRatio = { aspectRatio: iphoneWidth / iphoneHeight };

const ipadRatio = { aspectRatio: ipadWidth / ipadHeight };

const bezel = {
  iphone: { className: 'rounded-sheet border-4', style: iphoneRatio },
  ipad: { className: 'rounded-3xl border-8', style: ipadRatio },
} as const;

// The card on the dark screen while the app has no picture to show.
function Message({
  simulator,
  phase,
}: {
  simulator: SessionSimulator;
  phase: SimulatorPhase;
}): ReactElement | null {
  const { status, onOpenTerminal, onSelect, onPlay } = simulator;

  switch (phase.kind) {
    case 'starting':
      return <StartupStatus steps={phase.steps} />;
    case 'failed':
      return (
        <StartupFailure
          {...phase}
          onOpenTerminal={onOpenTerminal}
          onTryAgain={() => {
            if (status.build !== 'metro')
              return status.selected && onSelect(status.selected);

            // A build that failed is built again, not skipped for a cached one.
            return phase.step === 'build' && simulator.onRebuildNative
              ? simulator.onRebuildNative()
              : onPlay();
          }}
        />
      );
    case 'metro-stopped':
      return (
        <MetroStopped
          runName={phase.runName}
          onPlay={phase.unsaved ? onPlay : undefined}
        />
      );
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

  if (hasPicture(phase)) return simulator.renderScreen();

  if (phase?.kind === 'choose')
    return (
      <AppChooser
        candidates={phase.candidates}
        compact={compact}
        onChoose={simulator.onChoose}
      />
    );

  return (
    <View
      className={`flex-1 items-center justify-center bg-scrim/90 ${compact ? '' : 'rounded-2xl'}`}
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
  const choosing = status.phase?.kind === 'choose';
  const fullBleed = compact && !hasPicture(status.phase);
  const frame = bezel[open?.family ?? 'iphone'];

  // The list takes the place the device will have, with no frame round it.
  if (choosing)
    return (
      <View className="min-h-0 flex-1">
        <Screen simulator={simulator} compact />
      </View>
    );

  if (fullBleed)
    return (
      <View className="min-h-0 flex-1">
        <Screen simulator={simulator} compact />
      </View>
    );

  const label = open ? `${open.name} screen` : 'Simulator screen';

  // The device's own chrome when the Server has it, else the plain frame.
  if (simulator.skin)
    return (
      <View className="min-h-0 flex-1 items-center px-4 pb-4">
        <SimulatorSkinFrame skin={simulator.skin} label={label}>
          <Screen simulator={simulator} />
        </SimulatorSkinFrame>
      </View>
    );

  return (
    <View className="min-h-0 flex-1 items-center px-4 pb-4">
      <View
        className={`max-h-full w-full max-w-xs overflow-hidden border-scrim bg-scrim/90 ${frame.className}`}
        style={frame.style}
        accessibilityLabel={label}
      >
        <Screen simulator={simulator} />
      </View>
    </View>
  );
}
