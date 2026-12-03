import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { Icon } from '@repo/kit/primitives/content/icon';
import { LiquidGlass } from '@repo/kit/primitives/content/liquid-glass';
import { RichTextarea } from '@repo/kit/primitives/controls/rich-textarea';
import { cn } from '@repo/kit/utils';
import { useContext, type ComponentProps, type JSX } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { ComposerFeedBlur } from '#lib/product/composer-cover';
import { ComposerAgentModelControl } from '../composer-configuration/agent-model-control';
import { ComposerStatusControls } from '../composer-status/composer-status';
import { ComposerActionsSheet } from './composer-actions-sheet';
import { ComposerAndroidCallSlot } from './composer-android-call-slot';
import { ComposerAttachments } from './composer-card-attachments';
import type { CardLayout } from './composer-card-types';
import { conversationHasDraft } from './composer-conditions';
import { ComposerCallPointer } from './composer-conversation-pointer';
import { ComposerDraftScroll } from './composer-draft-scroll';
import { conversationIsOpenHere } from './composer-edge';
import { FollowUpAcceptance } from './composer-follow-up-acceptance';
import { microphoneOf } from './composer-mute-buttons';
import { sendButtonAction } from './composer-primary-action';
import type { ComposerConversation } from './composer-types';

interface ConversationSurfaceProps {
  platform: 'ios' | 'android';
  ownsPrimary: boolean;
  layout: CardLayout;
  field: ComponentProps<typeof RichTextarea>;
  conversation: ComposerConversation | undefined;
}

const fadeDuration = 150;

const startDiameter = 32;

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

  const composing =
    conversationHasDraft(layout.props.draft) ||
    (!conversationIsOpenHere(conversation) &&
      layout.sendState !== 'conversation' &&
      !layout.callPointer);

  const trailingWidth =
    size.call +
    (conversation?.kind === 'connected' ? size.call + size.gapWidth : 0);

  return (
    <View
      pointerEvents="box-none"
      className={cn(
        'w-full min-h-0 shrink flex-row items-end',
        platform === 'ios' && size.gap,
      )}
    >
      <ConversationField {...props} composing={composing} />
      {platform === 'android' ? (
        <ComposerAndroidCallSlot
          composing={composing}
          width={trailingWidth + size.gapWidth}
          duration={fadeDuration}
        >
          <CallButtons {...props} />
        </ComposerAndroidCallSlot>
      ) : (
        !composing &&
        (props.ownsPrimary ? (
          <View pointerEvents="none" style={{ width: trailingWidth }} />
        ) : (
          <CallButtons {...props} />
        ))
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
        props.platform === 'android' && 'border border-border',
        props.platform === 'android' &&
          (props.composing ? 'bg-card/80' : 'bg-card'),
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
  const { draft } = layout.props;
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
          <RichTextarea
            {...field}
            // Reveal the first native glyph in the commit that removes the call controls.
            hideNativeText={platform === 'android' && !composing}
            strongPlaceholder={platform === 'ios'}
            scrollWithParent={hasAttachments}
          />
        </View>
        <FollowUpAcceptance
          suggestion={field.inlineSuggestion}
          phone
          onAccept={layout.field.insertWord}
        />
        <ConversationAgentControl {...layout} />
        {(platform === 'android' || composing) && (
          <ConversationSend
            platform={platform}
            layout={layout}
            visible={composing}
          />
        )}
      </View>
    </ComposerDraftScroll>
  );
}

function ConversationAgentControl(layout: CardLayout): JSX.Element | null {
  const { configuration, status } = layout.props;

  if (configuration) {
    return (
      <ComposerAgentModelControl
        configuration={configuration}
        context={status?.context}
        disabled={layout.configurationInactive}
        iconOnly
      />
    );
  }

  return status ? (
    <ComposerStatusControls status={status} disabled={layout.inactive} />
  ) : null;
}

function ConversationSend({
  platform,
  layout,
  visible,
}: Pick<ConversationSurfaceProps, 'platform' | 'layout'> & {
  visible: boolean;
}): JSX.Element {
  const sendState =
    !visible || ['end', 'connecting'].includes(layout.sendState)
      ? 'blocked'
      : layout.sendState;

  const action = sendButtonAction({ ...layout, sendState }, false);

  return (
    <Animated.View
      entering={platform === 'ios' ? enter : undefined}
      // Keep the Android native glyph drawn before revealing its button.
      className={visible ? undefined : 'absolute right-0 opacity-0'}
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      aria-hidden={!visible}
    >
      <IconButton
        {...action}
        insetCircle={{
          diameter: geometry[platform].send,
          hitSize: 44,
          material: platform === 'ios' ? 'dark-glass' : 'solid',
        }}
      />
    </Animated.View>
  );
}

function CallButtons({
  platform,
  conversation,
  layout,
}: ConversationSurfaceProps): JSX.Element {
  const size = geometry[platform];
  const action = sendButtonAction(layout, false);
  const diameter = conversation?.kind === 'start' ? startDiameter : size.call;

  return (
    <Animated.View
      entering={enter}
      pointerEvents="box-none"
      className={cn('shrink-0 flex-row items-center', size.gap)}
    >
      {conversation?.kind === 'connected' && (
        <ConversationMicrophone
          platform={platform}
          conversation={conversation}
        />
      )}
      {layout.callPointer ? (
        <ComposerCallPointer elsewhere={layout.callPointer} inset />
      ) : (
        <IconButton
          {...action}
          size={platform === 'ios' ? 'sm' : 'md'}
          insetCircle={{
            diameter,
            hitSize: size.call,
            material: platform === 'ios' ? 'dark-glass' : 'solid',
          }}
        />
      )}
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
      danger={glass && mic.muted}
      insetGlyph={
        !glass && mic.muted ? (
          <Icon name={mic.icon} size="md" tone="danger" />
        ) : undefined
      }
      onPress={mic.onPress}
      insetCircle={{
        diameter: geometry[platform].call,
        material: glass ? 'clear' : 'tonal',
      }}
    />
  );
}
