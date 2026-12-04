import { Host } from '@expo/ui';
import {
  Button,
  GlassEffectContainer,
  HStack,
  Namespace,
  Rectangle,
  ZStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityHidden,
  accessibilityLabel,
  animation,
  Animation,
  buttonStyle,
  contentTransition,
  contentShape,
  fixedSize,
  foregroundStyle,
  frame,
  glassEffect,
  glassEffectId,
  shapes,
} from '@expo/ui/swift-ui/modifiers';
import { useNativeTheme } from '@repo/kit/native-theme';
import { liquidGlassAvailable } from '@repo/kit/primitives/content/liquid-glass';
import { NativeSymbol } from '@repo/kit/symbols/native-symbol';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import { useId, type JSX } from 'react';
import { StyleSheet, View } from 'react-native';
import { useCSSVariable } from 'uniwind';
import { conversationHasDraft } from './composer-conditions';
import { conversationIsOpenHere } from './composer-edge';
import { microphoneOf } from './composer-mute-buttons';
import type { NativeConversationActionsProps } from './composer-native-conversation-actions';

export function useNativeConversationActionsAvailable(): boolean {
  const reduced = useReducedMotionNow();

  return liquidGlassAvailable && !reduced;
}

const startDiameter = 32;

const startSymbol = 'voice-bars';

const callDiameter = 46;

const callGap = 6;

// The smaller Start circle is inset in the stable primary slot.
const glassSpacing = callGap + (callDiameter - startDiameter) / 2;

const morph = Animation.spring({ duration: 0.32 });

const glassPhase = {
  ready: 0,
  connecting: 1,
  connected: 2,
  typing: 3,
};

type Action = {
  id: 'primary' | 'microphone';
  label: string;
  symbol: typeof startSymbol | 'close' | 'voice' | 'voice-off';
  onPress: () => void;
};

function primaryOf({
  layout,
}: NativeConversationActionsProps): Action | undefined {
  const { conversation, draft } = layout.props;

  if (conversationHasDraft(draft)) return undefined;

  if (conversation?.kind === 'start' && layout.sendState === 'conversation')
    return {
      id: 'primary',
      label: 'Start Conversation',
      symbol: startSymbol,
      onPress: conversation.onStart,
    };

  if (conversationIsOpenHere(conversation))
    return {
      id: 'primary',
      label: 'End',
      symbol: 'close',
      onPress: conversation.onEnd,
    };

  return undefined;
}

function microphoneAction(
  props: NativeConversationActionsProps,
  primary: Action | undefined,
): Action | undefined {
  const { conversation } = props.layout.props;

  if (!primary || conversation?.kind !== 'connected') return undefined;

  const mic = microphoneOf(conversation.mutes);

  return {
    id: 'microphone',
    label: mic.label,
    symbol: mic.muted ? 'voice-off' : 'voice',
    onPress: mic.onPress,
  };
}

function phaseOf(
  props: NativeConversationActionsProps,
  primary: Action | undefined,
): number {
  if (!primary) return glassPhase.typing;

  if (primary.symbol === startSymbol) return glassPhase.ready;

  return props.layout.sendState === 'connecting'
    ? glassPhase.connecting
    : glassPhase.connected;
}

export function NativeConversationActions(
  props: NativeConversationActionsProps,
): JSX.Element {
  const namespace = useId();
  const { colorScheme } = useNativeTheme();
  const primary = primaryOf(props);
  const phase = phaseOf(props, primary);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Host
        style={StyleSheet.absoluteFill}
        colorScheme={colorScheme}
        ignoreSafeArea="all"
        pointerEvents="box-none"
      >
        <Namespace id={namespace}>
          <ConversationGlassRow
            namespace={namespace}
            phase={phase}
            primary={primary}
            mic={microphoneAction(props, primary)}
          />
        </Namespace>
      </Host>
    </View>
  );
}

function ConversationGlassRow({
  namespace,
  phase,
  primary,
  mic,
}: {
  namespace: string;
  phase: number;
  primary?: Action;
  mic?: Action;
}): JSX.Element {
  return (
    <HStack
      spacing={primary ? callGap : 0}
      alignment="bottom"
      modifiers={[
        frame({
          maxWidth: Infinity,
          maxHeight: Infinity,
          alignment: 'bottomTrailing',
        }),
        animation(morph, phase),
      ]}
    >
      <GlassField />
      {/* The primary button is the only candidate for the microphone's glass transition. */}
      <GlassEffectContainer
        spacing={glassSpacing}
        modifiers={[fixedSize({ horizontal: true }), animation(morph, phase)]}
      >
        <HStack spacing={callGap}>
          {mic && (
            <GlassAction key="microphone" namespace={namespace} action={mic} />
          )}
          {primary && (
            <GlassAction key="primary" namespace={namespace} action={primary} />
          )}
        </HStack>
      </GlassEffectContainer>
    </HStack>
  );
}

function GlassField(): JSX.Element {
  return (
    <Rectangle
      modifiers={[
        foregroundStyle('transparent'),
        accessibilityHidden(),
        glassEffect({ ['shape']: 'capsule', glass: { variant: 'regular' } }),
      ]}
    />
  );
}

function GlassAction({
  action,
  namespace,
}: {
  action: Action;
  namespace: string;
}): JSX.Element {
  const { colors } = useNativeTheme();
  const solid = action.id === 'primary';

  const diameter = action.symbol === startSymbol ? startDiameter : callDiameter;

  const darkTint = useCSSVariable('--color-neutral-900');
  const tint = solid && typeof darkTint === 'string' ? darkTint : undefined;

  const microphoneInk =
    action.symbol === 'voice-off' ? colors.danger : colors.foreground;

  const lightInk = useCSSVariable('--color-inset-control-glass-foreground');
  const ink = solid && typeof lightInk === 'string' ? lightInk : microphoneInk;

  return (
    <Button
      onPress={action.onPress}
      modifiers={[
        buttonStyle('plain'),
        frame({ width: diameter, height: diameter }),
        accessibilityLabel(action.label),
        glassEffect({
          ['shape']: 'circle',
          glass: { variant: 'clear', interactive: true, tint },
        }),
        glassEffectId(action.id, namespace),
        frame({ width: callDiameter, height: callDiameter }),
      ]}
    >
      <ZStack
        modifiers={[
          frame({ width: diameter, height: diameter }),
          contentShape(shapes.circle()),
          contentTransition('opacity'),
        ]}
      >
        <NativeSymbol
          name={action.symbol}
          size="sm"
          color={ink}
          swiftUIFallback="waveform"
        />
      </ZStack>
    </Button>
  );
}
