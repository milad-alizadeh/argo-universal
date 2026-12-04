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
  foregroundStyle,
  frame,
  glassEffect,
  glassEffectId,
  shapes,
  symbolEffect,
} from '@expo/ui/swift-ui/modifiers';
import { useNativeTheme } from '@repo/kit/native-theme';
import { liquidGlassAvailable } from '@repo/kit/primitives/content/liquid-glass';
import { NativeSymbol } from '@repo/kit/symbols/native-symbol';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import { useId, type JSX } from 'react';
import { StyleSheet, View } from 'react-native';
import { useCSSVariable } from 'uniwind';
import { conversationHasDraft } from './composer-conditions';
import { conversationControlGap } from './composer-control-sizes';
import { conversationIsOpenHere } from './composer-edge';
import { microphoneOf, speakerOf } from './composer-mute-buttons';
import type { NativeConversationActionsProps } from './composer-native-conversation-actions';

export function useNativeConversationActionsAvailable(): boolean {
  const reduced = useReducedMotionNow();

  return liquidGlassAvailable && !reduced;
}

const startSymbol = 'voice-bars';

const morph = Animation.spring({ duration: 0.32 });

const glassPhase = {
  ready: 0,
  connecting: 1,
  connected: 2,
  typing: 3,
};

type Action = {
  id: 'primary' | 'microphone' | 'speaker';
  label: string;
  symbol:
    | typeof startSymbol
    | 'close'
    | 'voice'
    | 'voice-off'
    | 'speaker'
    | 'speaker-off';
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

function muteActions(
  { layout }: NativeConversationActionsProps,
  primary: Action | undefined,
): Action[] {
  const { conversation } = layout.props;

  if (!primary || conversation?.kind !== 'connected') return [];

  const mic = microphoneOf(conversation.mutes);

  const actions: Action[] = [
    {
      id: 'microphone',
      label: mic.label,
      symbol: mic.icon,
      onPress: mic.onPress,
    },
  ];

  if (layout.wide) {
    const speaker = speakerOf(conversation.mutes);
    actions.push({
      id: 'speaker',
      label: speaker.label,
      symbol: speaker.icon,
      onPress: speaker.onPress,
    });
  }

  return actions;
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
            diameter={props.diameter}
            expanded={props.expanded}
            primary={primary}
            mutes={muteActions(props, primary)}
            pointerSlot={props.layout.callPointer !== undefined}
          />
        </Namespace>
      </Host>
    </View>
  );
}

const glassRowFrame = frame({
  maxWidth: Infinity,
  maxHeight: Infinity,
  alignment: 'bottomTrailing',
});

interface ConversationGlassRowProps {
  namespace: string;
  phase: number;
  diameter: number;
  expanded: boolean;
  primary?: Action;
  mutes: readonly Action[];
  pointerSlot: boolean;
}

function ConversationGlassRow({
  namespace,
  phase,
  diameter,
  expanded,
  primary,
  mutes,
  pointerSlot,
}: ConversationGlassRowProps): JSX.Element {
  return (
    <GlassEffectContainer
      spacing={conversationControlGap}
      modifiers={[animation(morph, phase), animation(morph, expanded)]}
    >
      <HStack
        spacing={conversationControlGap}
        alignment="bottom"
        modifiers={[glassRowFrame]}
      >
        <GlassField namespace={namespace} expanded={expanded} />
        {mutes.map((mute) => (
          <GlassAction
            key={mute.id}
            namespace={namespace}
            action={mute}
            diameter={diameter}
          />
        ))}
        {primary && (
          <GlassAction
            key="primary"
            namespace={namespace}
            action={primary}
            diameter={diameter}
            breathing={phase === glassPhase.connecting}
          />
        )}
        {pointerSlot && (
          <Rectangle
            modifiers={[
              foregroundStyle('transparent'),
              accessibilityHidden(),
              frame({ width: diameter, height: diameter }),
            ]}
          />
        )}
      </HStack>
    </GlassEffectContainer>
  );
}

function GlassField({
  namespace,
  expanded,
}: {
  namespace: string;
  expanded: boolean;
}): JSX.Element {
  const sheetRadius = useCSSVariable('--radius-sheet');

  const radius =
    typeof sheetRadius === 'number'
      ? sheetRadius
      : Number.parseFloat(sheetRadius ?? '');

  return (
    <Rectangle
      modifiers={[
        foregroundStyle('transparent'),
        accessibilityHidden(),
        glassEffect({
          ['shape']: expanded ? 'roundedRectangle' : 'capsule',
          cornerRadius: radius,
          glass: { variant: 'regular' },
        }),
        glassEffectId('field', namespace),
      ]}
    />
  );
}

// While the call connects, End's X breathes with SF Symbols' own effect until it connects.
const breathe = symbolEffect(
  { effect: 'breathe', style: 'pulse' },
  { options: { repeat: 'continuous' } },
);

function GlassAction({
  action,
  namespace,
  diameter,
  breathing = false,
}: {
  action: Action;
  namespace: string;
  diameter: number;
  breathing?: boolean;
}): JSX.Element {
  const { colors } = useNativeTheme();

  const ink = action.symbol.endsWith('-off')
    ? colors.danger
    : colors.foreground;

  return (
    <Button
      onPress={action.onPress}
      modifiers={[
        buttonStyle('plain'),
        frame({ width: diameter, height: diameter }),
        accessibilityLabel(action.label),
        glassEffect({
          ['shape']: 'circle',
          glass: { variant: 'regular', interactive: true },
        }),
        glassEffectId(action.id, namespace),
      ]}
    >
      <ZStack
        modifiers={[
          frame({ width: diameter, height: diameter }),
          contentShape(shapes.circle()),
          contentTransition('opacity'),
          ...(breathing ? [breathe] : []),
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
