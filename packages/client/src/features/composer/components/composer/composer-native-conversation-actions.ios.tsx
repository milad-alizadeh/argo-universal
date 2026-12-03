import { Host } from '@expo/ui';
import {
  Button,
  GlassEffectContainer,
  HStack,
  Namespace,
  Rectangle,
  RNHostView,
  Spacer,
  ZStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityHidden,
  accessibilityLabel,
  animation,
  Animation,
  background,
  buttonStyle,
  contentTransition,
  cornerRadius,
  foregroundStyle,
  frame,
  glassEffect,
  glassEffectId,
  padding,
} from '@expo/ui/swift-ui/modifiers';
import { useNativeTheme } from '@repo/kit/native-theme';
import { Icon } from '@repo/kit/primitives/content/icon';
import { liquidGlassAvailable } from '@repo/kit/primitives/content/liquid-glass';
import { TextClassContext } from '@repo/kit/primitives/content/text';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import { useId, type JSX } from 'react';
import { StyleSheet, View } from 'react-native';
import { conversationHasDraft } from './composer-conditions';
import { ConnectingRing } from './composer-connecting-ring';
import { conversationIsOpenHere } from './composer-edge';
import { microphoneOf } from './composer-mute-buttons';
import type { NativeConversationActionsProps } from './composer-native-conversation-actions';

export function useNativeConversationActionsAvailable(): boolean {
  const reduced = useReducedMotionNow();

  return liquidGlassAvailable && !reduced;
}

const startDiameter = 32;

const callDiameter = 46;

const callGap = 6;

const glassSpacing = 8;

const morph = Animation.spring({ duration: 0.32 });

const glassPhase = {
  hidden: 0,
  ready: 1,
  connecting: 2,
  connected: 3,
  typing: 4,
};

type Action = {
  id: 'primary' | 'microphone';
  label: string;
  icon: 'voice-bars' | 'close' | 'voice' | 'voice-off';
  diameter: number;
  onPress: () => void;
};

function primaryOf({
  layout,
  onCall,
  visible,
}: NativeConversationActionsProps): Action | undefined {
  if (!visible) return undefined;

  const { conversation, draft } = layout.props;

  if (conversation?.kind === 'start')
    return {
      id: 'primary',
      label: 'Start Conversation',
      icon: 'voice-bars',
      diameter: startDiameter,
      onPress: conversation.onStart,
    };

  if (
    !onCall ||
    !conversationIsOpenHere(conversation) ||
    conversationHasDraft(draft)
  )
    return undefined;

  return {
    id: 'primary',
    label: 'End',
    icon: 'close',
    diameter: callDiameter,
    onPress: conversation.onEnd,
  };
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
    icon: mic.muted ? 'voice-off' : 'voice',
    diameter: callDiameter,
    onPress: mic.onPress,
  };
}

function phaseOf(
  props: NativeConversationActionsProps,
  primary: Action | undefined,
): number {
  if (!props.visible) return glassPhase.hidden;

  if (!props.onCall) return glassPhase.ready;

  if (!primary) return glassPhase.typing;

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
    <View
      pointerEvents={props.visible ? 'box-none' : 'none'}
      style={StyleSheet.absoluteFill}
      className={props.onCall ? undefined : 'z-20'}
    >
      <Host
        style={StyleSheet.absoluteFill}
        colorScheme={colorScheme}
        ignoreSafeArea="all"
        pointerEvents="box-none"
      >
        <Namespace id={namespace}>
          <GlassEffectContainer
            spacing={glassSpacing}
            modifiers={[animation(morph, phase)]}
          >
            <ConversationGlassRow
              namespace={namespace}
              primary={primary}
              mic={microphoneAction(props, primary)}
              onCall={props.onCall}
              starting={phase === glassPhase.ready}
            />
          </GlassEffectContainer>
        </Namespace>
      </Host>
      {phase === glassPhase.connecting && (
        <View
          pointerEvents="none"
          className="absolute right-0 bottom-0"
          style={{ width: callDiameter, height: callDiameter }}
        >
          <ConnectingRing centered />
        </View>
      )}
    </View>
  );
}

function ConversationGlassRow({
  namespace,
  primary,
  mic,
  onCall,
  starting,
}: {
  namespace: string;
  primary?: Action;
  mic?: Action;
  onCall: boolean;
  starting: boolean;
}): JSX.Element {
  // The start and End states share a centre as well as an identity.
  const inset = starting ? (callDiameter - startDiameter) / 2 : 0;

  return (
    <HStack
      spacing={callGap}
      alignment="bottom"
      modifiers={[
        padding({ trailing: inset, bottom: inset }),
        frame({
          maxWidth: Infinity,
          maxHeight: Infinity,
          alignment: 'bottomTrailing',
        }),
      ]}
    >
      {onCall ? <GlassField namespace={namespace} /> : <Spacer minLength={0} />}
      {mic && (
        <GlassAction key="microphone" namespace={namespace} action={mic} />
      )}
      {primary && (
        <GlassAction key="primary" namespace={namespace} action={primary} />
      )}
    </HStack>
  );
}

function GlassField({ namespace }: { namespace: string }): JSX.Element {
  return (
    <Rectangle
      modifiers={[
        foregroundStyle('transparent'),
        accessibilityHidden(),
        glassEffect({ ['shape']: 'capsule', glass: { variant: 'clear' } }),
        glassEffectId('field', namespace),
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
  const fill = solid && colors.primary;

  return (
    <Button
      onPress={action.onPress}
      modifiers={[
        buttonStyle('plain'),
        accessibilityLabel(action.label),
        ...(fill ? [background(fill), cornerRadius(action.diameter / 2)] : []),
        glassEffect({
          ['shape']: 'circle',
          glass: { variant: 'clear', interactive: true },
        }),
        glassEffectId(action.id, namespace),
      ]}
    >
      <ZStack
        modifiers={[
          frame({ width: action.diameter, height: action.diameter }),
          contentTransition('opacity'),
        ]}
      >
        <RNHostView matchContents>
          <View pointerEvents="none">
            <TextClassContext
              value={solid ? 'text-primary-foreground' : 'text-foreground'}
            >
              <Icon
                name={action.icon}
                size="sm"
                tone={action.icon === 'voice-off' ? 'danger' : undefined}
              />
            </TextClassContext>
          </View>
        </RNHostView>
      </ZStack>
    </Button>
  );
}
