import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { LiquidGlass } from '@repo/kit/primitives/content/liquid-glass';
import { RichTextarea } from '@repo/kit/primitives/controls/rich-textarea';
import { cn } from '@repo/kit/utils';
import { useContext, type ComponentProps, type JSX } from 'react';
import { View } from 'react-native';
import Animated, {
  FadeIn,
  ReduceMotion,
  useAnimatedStyle,
  withTiming,
} from 'react-native-reanimated';
import { ComposerFeedBlur } from '#lib/product/composer-cover';
import { ComposerAgentModelControl } from '../composer-configuration/agent-model-control';
import { ComposerActionsSheet } from './composer-actions-sheet';
import { ComposerAttachments } from './composer-card-attachments';
import type { CardLayout } from './composer-card-types';
import { conversationHasDraft } from './composer-conditions';
import { ConnectingRing } from './composer-connecting-ring';
import { ComposerDraftScroll } from './composer-draft-scroll';
import { FollowUpAcceptance } from './composer-follow-up-acceptance';
import { microphoneOf } from './composer-mute-buttons';
import { sendButtonAction } from './composer-primary-action';
import type { ComposerConversation } from './composer-types';

interface ConversationSurfaceProps {
  platform: 'ios' | 'android';
  ownsPrimary: boolean;
  layout: CardLayout;
  field: ComponentProps<typeof RichTextarea>;
  conversation: Extract<
    ComposerConversation,
    { kind: 'connecting' | 'connected' }
  >;
}

const fadeDuration = 150;

const enter = FadeIn.duration(fadeDuration).reduceMotion(ReduceMotion.Never);

const geometry = {
  ios: {
    padding: 'pl-0.5 pr-px',
    gap: 'gap-1.5',
    gapWidth: 6,
    call: 46,
    send: 34,
  },
  android: {
    padding: 'pl-0.5 pr-0.5',
    gap: 'gap-2',
    gapWidth: 8,
    call: 48,
    send: 36,
  },
} as const;

export function ConversationComposerSurface(
  props: ConversationSurfaceProps,
): JSX.Element {
  const { platform, layout, conversation } = props;
  const size = geometry[platform];
  const composing = conversationHasDraft(layout.props.draft);

  const trailingWidth =
    size.call +
    (conversation.kind === 'connected' ? size.call + size.gapWidth : 0);

  return (
    <View
      pointerEvents="box-none"
      className={cn('w-full min-h-0 shrink flex-row items-end', size.gap)}
    >
      <ConversationField {...props} composing={composing} />
      {props.ownsPrimary ? (
        !composing && (
          <View pointerEvents="none" style={{ width: trailingWidth }} />
        )
      ) : (
        <FadingCallButtons {...props} composing={composing} />
      )}
    </View>
  );
}

type DraftProps = ConversationSurfaceProps & { composing: boolean };

function ConversationField(props: DraftProps): JSX.Element {
  const blur = useContext(ComposerFeedBlur);

  const content = (
    <>
      {blur}
      <ConversationDraft {...props} />
    </>
  );

  return (
    <View
      className={cn(
        'min-h-0 min-w-0 flex-1 shrink overflow-hidden rounded-full',
        props.platform === 'android' && 'border border-border bg-card',
      )}
    >
      {props.platform === 'ios' && !props.ownsPrimary ? (
        <LiquidGlass corners="pill" clear>
          {content}
        </LiquidGlass>
      ) : (
        content
      )}
    </View>
  );
}

function ConversationDraft({
  platform,
  layout,
  field,
  composing,
}: DraftProps): JSX.Element {
  const { configuration, status, draft } = layout.props;
  const size = geometry[platform];
  const hasAttachments = draft.attachments.length > 0;

  return (
    <ComposerDraftScroll followsCaret={hasAttachments}>
      <ComposerAttachments {...layout} />
      <View
        testID="conversation-message-field"
        className={cn('min-w-0 flex-row items-center', size.padding)}
        style={{ minHeight: size.call }}
      >
        <ComposerActionsSheet {...layout} conversation />
        <View className="min-w-0 flex-1 py-2">
          <RichTextarea {...field} scrollWithParent={hasAttachments} />
        </View>
        <FollowUpAcceptance
          suggestion={field.inlineSuggestion}
          phone
          onAccept={layout.field.insertWord}
        />
        {configuration && (
          <ComposerAgentModelControl
            configuration={configuration}
            context={status?.context}
            disabled={layout.configurationInactive}
            iconOnly
          />
        )}
        {composing && <ConversationSend platform={platform} layout={layout} />}
      </View>
    </ComposerDraftScroll>
  );
}

function ConversationSend({
  platform,
  layout,
}: Pick<ConversationSurfaceProps, 'platform' | 'layout'>): JSX.Element {
  const sendState = ['end', 'connecting'].includes(layout.sendState)
    ? 'blocked'
    : layout.sendState;

  const action = sendButtonAction({ ...layout, sendState }, false);

  return (
    <Animated.View entering={enter}>
      <IconButton
        {...action}
        insetCircle={{
          diameter: geometry[platform].send,
          hitSize: 44,
          material: 'solid',
        }}
      />
    </Animated.View>
  );
}

function FadingCallButtons({
  platform,
  conversation,
  layout,
  composing,
}: DraftProps): JSX.Element {
  const size = geometry[platform];
  const connecting = conversation.kind === 'connecting';

  const fade = useAnimatedStyle(
    () => ({
      opacity: withTiming(composing ? 0 : 1, {
        duration: fadeDuration,
        reduceMotion: ReduceMotion.Never,
      }),
    }),
    [composing],
  );

  const end = sendButtonAction(
    { ...layout, sendState: connecting ? 'connecting' : 'end' },
    false,
  );

  return (
    <Animated.View
      aria-hidden={composing}
      pointerEvents={composing ? 'none' : 'box-none'}
      style={fade}
      className={cn(
        'shrink-0 flex-row items-center',
        size.gap,
        composing && 'absolute right-0 bottom-0',
      )}
    >
      {conversation.kind === 'connected' && (
        <ConversationMicrophone
          platform={platform}
          conversation={conversation}
        />
      )}
      <View>
        <IconButton
          {...end}
          size={platform === 'ios' ? 'sm' : 'md'}
          insetCircle={{ diameter: size.call, material: 'solid' }}
        />
        {connecting && <ConnectingRing centered />}
      </View>
    </Animated.View>
  );
}

function ConversationMicrophone({
  platform,
  conversation,
}: {
  platform: ConversationSurfaceProps['platform'];
  conversation: Extract<ComposerConversation, { kind: 'connected' }>;
}): JSX.Element {
  const mic = microphoneOf(conversation.mutes);
  const glass = platform === 'ios';

  return (
    <IconButton
      accessibilityLabel={mic.label}
      accessibilityState={{ selected: mic.muted }}
      testID={mic.id}
      icon={mic.icon}
      size={glass ? 'sm' : 'md'}
      danger={mic.muted}
      onPress={mic.onPress}
      insetCircle={{
        diameter: geometry[platform].call,
        material: glass ? 'clear' : 'tonal',
      }}
    />
  );
}
