import type {
  SimulatorFamily,
  SimulatorPhase,
  SimulatorSkin,
  SimulatorStatus,
} from '@repo/contracts';
import { Spinner } from '@repo/kit/primitives/status/spinner';
import { useState, type ReactElement, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated from 'react-native-reanimated';
import { SimulatorSkinFrame } from './simulator-skin-frame';
import {
  MetroStopped,
  NotStarted,
  StartupFailure,
  StartupStatus,
  WaitingForSimulator,
} from './simulator-stage-states';
import type {
  SessionSimulator,
  SimulatorSkinState,
  Size,
} from './simulator-types';
import { useFrameReveal, type FrameReveal } from './use-frame-reveal';
import { isEmpty, reopens } from './use-open-device';

// Real Xcode skin proportions, so the loading area holds the frame's place before the skin arrives.
const iphoneSkinWidth = 454;

const iphoneSkinHeight = 908;

const ipadSkinWidth = 1134;

const ipadSkinHeight = 1477;

const skinRatio: Record<SimulatorFamily, number> = {
  iphone: iphoneSkinWidth / iphoneSkinHeight,
  ipad: ipadSkinWidth / ipadSkinHeight,
};

// Plain screen proportions when a device has no Xcode chrome.
const iphoneScreenWidth = 1206;

const iphoneScreenHeight = 2622;

const ipadScreenWidth = 3;

const ipadScreenHeight = 4;

const screenRatio: Record<SimulatorFamily, number> = {
  iphone: iphoneScreenWidth / iphoneScreenHeight,
  ipad: ipadScreenWidth / ipadScreenHeight,
};

function resolveStageRatio(
  family: SimulatorFamily,
  skin: SimulatorSkinState | undefined,
  opening: boolean,
): number {
  if (skin?.kind === 'ready') return skin.skin.width / skin.skin.height;

  return skin?.kind === 'loading' || opening
    ? skinRatio[family]
    : screenRatio[family];
}

function LoadingFrame({
  label,
  style,
}: {
  label: string;
  style: FrameReveal['loadingStyle'];
}): ReactElement {
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, style]}
      className="items-center justify-center"
      accessibilityLiveRegion="polite"
      pointerEvents="none"
    >
      <Spinner accessibilityLabel={label} />
    </Animated.View>
  );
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
  const { status, onOpenTerminal, onSelect, onPlay, onStart } = simulator;

  switch (phase.kind) {
    case 'starting':
      return <StartupStatus steps={phase.steps} />;
    case 'waiting':
      return <WaitingForSimulator {...phase} devices={status.devices} />;
    case 'failed':
      return (
        <StartupFailure
          {...phase}
          onOpenTerminal={onOpenTerminal}
          onTryAgain={() => {
            // A lease that was refused opened no device, so it is asked for again.
            if (status.selected === null) return onStart();

            if (status.build !== 'metro') return onSelect(status.selected);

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
      {phase ? (
        <Message simulator={simulator} phase={phase} />
      ) : (
        isEmpty(simulator.status) && <NotStarted onStart={simulator.onStart} />
      )}
    </View>
  );
}

function StageFrame({
  simulator,
  skin,
  size,
  onSkinSettled,
}: {
  simulator: SessionSimulator;
  skin: SimulatorSkin | null;
  size: Size;
  onSkinSettled: (image: string) => void;
}): ReactElement {
  if (skin)
    return (
      <SimulatorSkinFrame
        skin={skin}
        size={size}
        onSettled={() => onSkinSettled(skin.image)}
      >
        <Screen simulator={simulator} />
      </SimulatorSkinFrame>
    );

  return (
    <View className="flex-1 overflow-hidden rounded-2xl bg-scrim/90">
      <Screen simulator={simulator} />
    </View>
  );
}

interface StageState {
  family: SimulatorFamily;
  label: string;
  loadingLabel: string;
  opening: boolean;
  waitingForSkin: boolean;
  readySkin: SimulatorSkin | null;
  revealKey: string;
}

function deriveStageState({
  status,
  skin,
}: Pick<SessionSimulator, 'status' | 'skin'>): StageState {
  const open = status.devices.find(({ udid }) => udid === status.selected);
  const opening = reopens(status);
  const readySkin = skin?.kind === 'ready' ? skin.skin : null;

  return {
    family: open?.family ?? status.devices[0]?.family ?? 'iphone',
    label: open ? `${open.name} screen` : 'Simulator screen',
    loadingLabel: open ? `Loading ${open.name}` : 'Loading Simulator',
    opening,
    waitingForSkin: skin?.kind === 'loading' || opening,
    readySkin,
    revealKey: readySkin?.image ?? status.selected ?? 'stage',
  };
}

function CompactStage({
  simulator,
  state,
  loading,
  frameStyle,
}: {
  simulator: SessionSimulator;
  state: Pick<StageState, 'label' | 'opening'>;
  loading: ReactNode;
  frameStyle: FrameReveal['frameStyle'];
}): ReactElement {
  return (
    <View className="min-h-0 flex-1" accessibilityLabel={state.label}>
      {loading}
      {!state.opening && (
        <Animated.View style={[StyleSheet.absoluteFill, frameStyle]}>
          <Screen simulator={simulator} compact />
        </Animated.View>
      )}
    </View>
  );
}

// The open device: reserves the frame's place while loading, then cross-fades to the real frame.
export function SimulatorStage({
  simulator,
  compact,
}: {
  simulator: SessionSimulator;
  compact?: boolean;
}): ReactElement {
  const state = deriveStageState(simulator);
  const [loadedImage, setLoadedImage] = useState<string | null>(null);
  const imageReady = !state.readySkin || loadedImage === state.readySkin.image;
  const ready = compact ? !state.opening : !state.waitingForSkin && imageReady;
  const reveal = useFrameReveal(ready, state.revealKey);

  const loading = reveal.showLoading ? (
    <LoadingFrame label={state.loadingLabel} style={reveal.loadingStyle} />
  ) : null;

  if (compact)
    return (
      <CompactStage
        simulator={simulator}
        state={state}
        loading={loading}
        frameStyle={reveal.frameStyle}
      />
    );

  return (
    <Fit ratio={resolveStageRatio(state.family, simulator.skin, state.opening)}>
      {(size) => (
        <View style={size} accessibilityLabel={state.label}>
          {loading}
          {!state.waitingForSkin && (
            <Animated.View
              style={[StyleSheet.absoluteFill, reveal.frameStyle]}
              pointerEvents={ready ? 'auto' : 'none'}
            >
              <StageFrame
                simulator={simulator}
                skin={state.readySkin}
                size={size}
                onSkinSettled={setLoadedImage}
              />
            </Animated.View>
          )}
        </View>
      )}
    </Fit>
  );
}
