import type { SimulatorPhase, SimulatorStatus } from '@repo/contracts';
import { useState, type ReactElement, type ReactNode } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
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

const bezel = {
  iphone: {
    className: 'rounded-sheet border-4',
    ratio: iphoneWidth / iphoneHeight,
  },
  ipad: { className: 'rounded-3xl border-8', ratio: ipadWidth / ipadHeight },
} as const;

interface Size {
  width: number;
  height: number;
}

// The largest box of this width-to-height ratio that fits the space, as wide as the pane allows.
const fitted = (space: Size, ratio: number): Size => {
  const width = Math.min(space.width, space.height * ratio);

  return { width, height: width / ratio };
};

// Fills the pane with the device at its own ratio: full width until the height runs out.
function Fit({
  ratio,
  children,
}: {
  ratio: number;
  children: (size: Size) => ReactNode;
}): ReactElement {
  const [space, setSpace] = useState<Size | null>(null);

  const onLayout = ({ nativeEvent }: LayoutChangeEvent): void =>
    setSpace({
      width: nativeEvent.layout.width,
      height: nativeEvent.layout.height,
    });

  return (
    <View className="min-h-0 flex-1 px-4 pb-4">
      <View className="min-h-0 flex-1 items-center" onLayout={onLayout}>
        {space && children(fitted(space, ratio))}
      </View>
    </View>
  );
}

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

const hasPicture = ({ phase, streaming }: SimulatorStatus): boolean =>
  (streaming ?? phase?.kind === 'live') || phase?.kind === 'reconnecting';

// A phone shows the picture or a dark message edge to edge; a wide window keeps the picture in its device frame.
function Screen({
  simulator,
  compact,
}: {
  simulator: SessionSimulator;
  compact?: boolean;
}): ReactNode {
  const { phase } = simulator.status;

  if (hasPicture(simulator.status)) return simulator.renderScreen();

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
  const fullBleed = compact;
  const frame = bezel[open?.family ?? 'iphone'];

  if (fullBleed)
    return (
      <View className="min-h-0 flex-1">
        <Screen simulator={simulator} compact />
      </View>
    );

  const label = open ? `${open.name} screen` : 'Simulator screen';

  // The device's own chrome when the Server has it, else the plain frame.
  const { skin } = simulator;

  if (skin)
    return (
      <Fit ratio={skin.width / skin.height}>
        {(size) => (
          <SimulatorSkinFrame skin={skin} label={label} size={size}>
            <Screen simulator={simulator} />
          </SimulatorSkinFrame>
        )}
      </Fit>
    );

  return (
    <Fit ratio={frame.ratio}>
      {(size) => (
        <View
          className={`overflow-hidden border-scrim bg-scrim/90 ${frame.className}`}
          style={size}
          accessibilityLabel={label}
        >
          <Screen simulator={simulator} />
        </View>
      )}
    </Fit>
  );
}
