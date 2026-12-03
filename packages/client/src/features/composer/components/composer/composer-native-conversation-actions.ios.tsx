import {
  GlassEffectContainer,
  HStack,
  Image,
  Namespace,
  Spacer,
  Rectangle,
  RNHostView,
  ZStack,
  Button,
} from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  accessibilityHidden,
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
import { Host } from '@repo/kit/primitives/native/host';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import { useId, type ComponentProps, type JSX } from 'react';
import { StyleSheet, View } from 'react-native';
import { conversationHasDraft } from './composer-conditions';
import { ConnectingRing } from './composer-connecting-ring';
import { conversationIsOpenHere } from './composer-edge';
import { microphoneOf } from './composer-mute-buttons';
import type { NativeConversationActionsProps } from './composer-native-conversation-actions';
import { sendButtonAction } from './composer-primary-action';

export function useNativeConversationActionsAvailable(): boolean {
  const reduced = useReducedMotionNow();

  return liquidGlassAvailable && !reduced;
}

type Glyph =
  | NonNullable<ComponentProps<typeof Image>['systemName']>
  | 'voice-bars';

interface Action {
  id: string;
  label: string;
  glyph: Glyph;
  diameter: number;
  onPress: () => void;
  muted?: boolean;
}

function primaryOf({
  layout,
  onCall,
  visible,
}: NativeConversationActionsProps): Action | undefined {
  if (!visible) return undefined;
  const { conversation } = layout.props;
  const common = {
    id: 'primary',
    label: sendButtonAction(layout, false).accessibilityLabel,
  };
  if (conversation?.kind === 'start')
    return {
      ...common,
      glyph: 'voice-bars',
      diameter: 32,
      onPress: conversation.onStart,
    };
  if (
    !onCall ||
    !conversationIsOpenHere(conversation) ||
    conversationHasDraft(layout.props.draft)
  )
    return undefined;
  if (layout.sendState === 'end' || layout.sendState === 'connecting')
    return {
      ...common,
      glyph: 'xmark',
      diameter: 46,
      onPress: conversation.onEnd,
    };
  return undefined;
}

const morph = Animation.spring({ duration: 0.32 });

export function NativeConversationActions(
  props: NativeConversationActionsProps,
): JSX.Element {
  const namespace = useId();
  const primary = primaryOf(props);
  const { conversation } = props.layout.props;
  const starting = props.layout.sendState === 'conversation';
  const ending = primary?.glyph === 'xmark';
  const connecting = props.layout.sendState === 'connecting';
  const microphone =
    ending && conversation?.kind === 'connected'
      ? microphoneOf(conversation.mutes)
      : undefined;
  const phase = starting
    ? 1
    : ending
      ? connecting
        ? 2
        : 3
      : props.onCall
        ? 4
        : 0;
  // Centre the 32-point start button on the same point as its 46-point End state.
  const primaryInset = starting ? (46 - 32) / 2 : 0;

  return (
    <View
      pointerEvents={props.visible ? 'box-none' : 'none'}
      style={StyleSheet.absoluteFill}
      className={props.onCall ? undefined : 'z-20'}
    >
      <Host
        style={StyleSheet.absoluteFill}
        ignoreSafeArea="all"
        pointerEvents="box-none"
      >
        <Namespace id={namespace}>
          <GlassEffectContainer
            spacing={8}
            modifiers={[animation(morph, phase)]}
          >
            <HStack
              spacing={6}
              alignment="bottom"
              modifiers={[
                padding({ trailing: primaryInset, bottom: primaryInset }),
                frame({
                  maxWidth: Infinity,
                  maxHeight: Infinity,
                  alignment: 'bottomTrailing',
                }),
              ]}
            >
              {props.onCall ? (
                <Rectangle
                  modifiers={[
                    foregroundStyle('transparent'),
                    accessibilityHidden(),
                    glassEffect({
                      shape: 'capsule',
                      glass: { variant: 'clear' },
                    }),
                    glassEffectId('field', namespace),
                  ]}
                />
              ) : (
                <Spacer minLength={0} />
              )}
              {microphone && (
                <GlassAction
                  key="microphone"
                  namespace={namespace}
                  action={{
                    id: 'microphone',
                    label: microphone.label,
                    glyph: microphone.muted ? 'mic.slash' : 'mic',
                    diameter: 46,
                    muted: microphone.muted,
                    onPress: microphone.onPress,
                  }}
                />
              )}
              {primary && (
                <GlassAction
                  key="primary"
                  namespace={namespace}
                  action={primary}
                />
              )}
            </HStack>
          </GlassEffectContainer>
        </Namespace>
      </Host>
      {connecting && ending && (
        <View className="pointer-events-none absolute right-0 bottom-0 size-[46px]">
          <ConnectingRing centered />
        </View>
      )}
    </View>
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
  const ink = solid
    ? colors.primaryForeground
    : action.muted
      ? colors.danger
      : colors.foreground;
  return (
    <Button
      onPress={action.onPress}
      modifiers={[
        buttonStyle('plain'),
        accessibilityLabel(action.label),
        ...(solid && colors.primary
          ? [background(colors.primary), cornerRadius(action.diameter / 2)]
          : []),
        glassEffect({
          shape: 'circle',
          glass: { variant: 'clear', interactive: true },
        }),
        glassEffectId(action.id, namespace),
      ]}
    >
      <ZStack
        modifiers={[
          frame({ width: action.diameter, height: action.diameter }),
          ...(ink ? [foregroundStyle(ink)] : []),
          contentTransition('opacity'),
        ]}
      >
        {action.glyph === 'voice-bars' ? (
          <RNHostView matchContents>
            <View pointerEvents="none">
              <Icon
                name="voice-bars"
                size="sm"
                className="text-primary-foreground"
              />
            </View>
          </RNHostView>
        ) : (
          <Image systemName={action.glyph} size={17} />
        )}
      </ZStack>
    </Button>
  );
}
