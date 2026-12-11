import type {
  SimulatorFamily,
  SimulatorPhase,
  SimulatorSkin,
  SimulatorStatus,
} from '@repo/contracts';
import { useAnimatedStyle } from '@repo/kit/animated-hooks';
import { bezierEasing } from '@repo/kit/bezier-easing';
import { easingCurve, motionDuration } from '@repo/kit/motion';
import { Spinner } from '@repo/kit/primitives/status/spinner';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SimulatorSkinFrame } from './simulator-skin-frame';
import {
  MetroStopped,
  StartupFailure,
  StartupStatus,
} from './simulator-stage-states';
import type { SessionSimulator, Size } from './simulator-types';

// Real Xcode skin proportions, so the loading area holds the frame's final size and position before the skin arrives.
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

const frameFadeEase = bezierEasing(easingCurve.decelerate);

const stageRatio = (
  family: SimulatorFamily,
  skin: SimulatorSkin | null | undefined,
  waitingForSkin: boolean,
): number => {
  if (skin) return skin.width / skin.height;

  return waitingForSkin ? skinRatio[family] : screenRatio[family];
};

// Fades the real frame in once it is ready, holding still under Reduce Motion.
function useFrameOpacity(
  ready: boolean,
): ReturnType<typeof useAnimatedStyle<ViewStyle>> {
  const reduced = useReducedMotionNow();
  const opacity = useSharedValue(ready ? 1 : 0);

  useEffect(() => {
    if (!ready) {
      cancelAnimation(opacity);
      opacity.set(0);

      return;
    }

    if (reduced) {
      opacity.set(1);

      return;
    }

    opacity.set(
      withTiming(1, {
        duration: motionDuration.enter,
        easing: frameFadeEase,
      }),
    );
  }, [ready, reduced, opacity]);

  useEffect(() => (): void => cancelAnimation(opacity), [opacity]);

  return useAnimatedStyle(() => ({ opacity: opacity.get() }), [opacity]);
}

function LoadingFrame({ label }: { label: string }): ReactElement {
  return (
    <View
      style={StyleSheet.absoluteFill}
      className="items-center justify-center"
      accessibilityLiveRegion="polite"
    >
      <Spinner accessibilityLabel={label} />
    </View>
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

// The real Xcode skin when available, else the borderless screen with no custom bezel.
function StageFrame({
  simulator,
  size,
  onSkinReady,
}: {
  simulator: SessionSimulator;
  size: Size;
  onSkinReady: (image: string) => void;
}): ReactElement {
  const { skin } = simulator;

  if (skin)
    return (
      <SimulatorSkinFrame
        skin={skin}
        size={size}
        onReady={() => onSkinReady(skin.image)}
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
}

function stageState(simulator: SessionSimulator): StageState {
  const { status } = simulator;
  const open = status.devices.find(({ udid }) => udid === status.selected);
  const opening = status.selected === null && status.phase === null;

  return {
    family: open?.family ?? status.devices[0]?.family ?? 'iphone',
    label: open ? `${open.name} screen` : 'Simulator screen',
    loadingLabel: open ? `Loading ${open.name}` : 'Loading Simulator',
    opening,
    waitingForSkin: Boolean(simulator.skinLoading) || opening,
  };
}

// The open device: a quiet loading area holding the final frame's place until ready, then the real frame faded in.
export function SimulatorStage({
  simulator,
  compact,
}: {
  simulator: SessionSimulator;
  compact?: boolean;
}): ReactElement {
  const { skin } = simulator;

  const { family, label, loadingLabel, opening, waitingForSkin } =
    stageState(simulator);

  const [loadedImage, setLoadedImage] = useState<string | null>(null);
  const imageReady = !skin || loadedImage === skin.image;
  const frameReady = compact ? !opening : !waitingForSkin && imageReady;
  const fadeStyle = useFrameOpacity(frameReady);

  if (compact)
    return (
      <View className="min-h-0 flex-1" accessibilityLabel={label}>
        {opening ? (
          <LoadingFrame label={loadingLabel} />
        ) : (
          <Animated.View style={[StyleSheet.absoluteFill, fadeStyle]}>
            <Screen simulator={simulator} compact />
          </Animated.View>
        )}
      </View>
    );

  return (
    <Fit ratio={stageRatio(family, skin, waitingForSkin)}>
      {(size) => (
        <View style={size} accessibilityLabel={label}>
          {!frameReady && <LoadingFrame label={loadingLabel} />}
          {!waitingForSkin && (
            <Animated.View
              style={[StyleSheet.absoluteFill, fadeStyle]}
              pointerEvents={frameReady ? 'auto' : 'none'}
            >
              <StageFrame
                simulator={simulator}
                size={size}
                onSkinReady={setLoadedImage}
              />
            </Animated.View>
          )}
        </View>
      )}
    </Fit>
  );
}
