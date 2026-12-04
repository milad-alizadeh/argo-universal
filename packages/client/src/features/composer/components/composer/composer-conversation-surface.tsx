import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { LiquidGlass } from '@repo/kit/primitives/content/liquid-glass';
import { RichTextarea } from '@repo/kit/primitives/controls/rich-textarea';
import { cn } from '@repo/kit/utils';
import { useContext, type ComponentProps, type JSX } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { ComposerFeedBlur } from '#lib/product/composer-cover';
import {
  ComposerAgentModelControl,
  ComposerModeControl,
} from '../composer-configuration/composer-configuration';
import { ComposerStatusControls } from '../composer-status/composer-status';
import { ComposerActionsSheet } from './composer-actions-sheet';
import { ComposerAndroidCallSlot } from './composer-android-call-slot';
import { ComposerAttachments } from './composer-card-attachments';
import type { CardLayout } from './composer-card-types';
import { conversationHasDraft } from './composer-conditions';
import {
  composerFieldControlSize,
  conversationControlGap,
} from './composer-control-sizes';
import { ComposerCallPointer } from './composer-conversation-pointer';
import { ComposerDraftScroll } from './composer-draft-scroll';
import { conversationIsOpenHere } from './composer-edge';
import { FollowUpAcceptance } from './composer-follow-up-acceptance';
import { microphoneOf, speakerOf } from './composer-mute-buttons';
import { sendButtonAction } from './composer-primary-action';
import { ComposerAttachmentOrCancel } from './composer-queue-cancel';
import type { ComposerConversation } from './composer-types';

interface ConversationSurfaceProps {
  platform: 'ios' | 'android';
  ownsPrimary: boolean;
  layout: CardLayout;
  field: ComponentProps<typeof RichTextarea>;
  conversation: ComposerConversation | undefined;
}

const fadeDuration = 150;

const enter = FadeIn.duration(fadeDuration).reduceMotion(ReduceMotion.Never);

const geometry = {
  ios: {
    padding: 'pl-0.5 pr-px',
    gap: 'gap-1.5',
    gapWidth: conversationControlGap,
    call: composerFieldControlSize.hitSize,
  },
  android: {
    padding: 'pl-0.5 pr-0.5',
    gap: 'gap-2',
    gapWidth: 8,
    call: 48,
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

  const muteCount = platform === 'ios' && layout.wide ? 2 : 1;
  const trailingSlots = conversation?.kind === 'connected' ? muteCount : 0;

  const trailingWidth = size.call + trailingSlots * (size.call + size.gapWidth);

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
        (props.ownsPrimary && !layout.callPointer ? (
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

  const expanded =
    props.platform === 'ios' && props.layout.props.draft.attachments.length > 0;

  const content = (
    <>
      {blur}
      <ConversationDraft {...props} />
    </>
  );

  return (
    <View
      className={cn(
        'min-h-0 min-w-0 flex-1 shrink overflow-hidden',
        expanded ? 'rounded-sheet' : 'rounded-full',
        props.platform === 'android' && 'border border-border',
        props.platform === 'android' &&
          (props.composing ? 'bg-card/80' : 'bg-card'),
      )}
    >
      {props.platform === 'ios' && !props.ownsPrimary ? (
        <LiquidGlass corners={expanded ? 'sheet' : 'pill'} clear>
          {content}
        </LiquidGlass>
      ) : (
        content
      )}
    </View>
  );
}

function ConversationDraft(props: DraftProps): JSX.Element {
  const { platform, layout, field, composing } = props;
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
        {layout.props.queueEdit ? (
          <ComposerAttachmentOrCancel {...layout} />
        ) : (
          <ComposerActionsSheet {...layout} conversation />
        )}
        <View className="min-w-0 flex-1 py-2">
          <RichTextarea
            {...field}
            // Reveal the first native glyph in the commit that removes the call controls.
            hideNativeText={platform === 'android' && !composing}
            scrollWithParent={hasAttachments}
          />
        </View>
        <FollowUpAcceptance
          suggestion={field.inlineSuggestion}
          phone
          onAccept={layout.field.insertWord}
        />
        <ConversationAgentControl {...layout} />
        {layout.props.queueEdit && layout.props.configuration && (
          <ComposerModeControl
            configuration={layout.props.configuration}
            disabled={layout.inactive}
          />
        )}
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
          ...composerFieldControlSize,
          material: platform === 'ios' ? 'plain' : 'solid',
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
  const compact = platform === 'ios' || conversation?.kind === 'start';

  const insetCircle = {
    diameter: compact ? composerFieldControlSize.diameter : size.call,
    hitSize: size.call,
    material: platform === 'ios' ? 'clear' : 'solid',
  } as const;

  return (
    <Animated.View
      entering={enter}
      pointerEvents="box-none"
      className={cn('shrink-0 flex-row items-center', size.gap)}
    >
      {conversation?.kind === 'connected' && (
        <ConversationMute
          platform={platform}
          control={microphoneOf(conversation.mutes)}
        />
      )}
      {platform === 'ios' &&
        layout.wide &&
        conversation?.kind === 'connected' && (
          <ConversationMute
            platform={platform}
            control={speakerOf(conversation.mutes)}
          />
        )}
      {layout.callPointer ? (
        <ComposerCallPointer
          elsewhere={layout.callPointer}
          inset
          insetCircle={insetCircle}
        />
      ) : (
        <IconButton
          {...sendButtonAction(layout, false)}
          size={platform === 'ios' ? 'sm' : 'md'}
          insetCircle={insetCircle}
        />
      )}
    </Animated.View>
  );
}

function ConversationMute({
  platform,
  control,
}: {
  platform: ConversationSurfaceProps['platform'];
  control: ReturnType<typeof microphoneOf>;
}): JSX.Element {
  const glass = platform === 'ios';
  const androidMaterial = control.muted ? 'solid-danger' : 'tonal';

  return (
    <IconButton
      accessibilityLabel={control.label}
      accessibilityState={{ selected: control.muted }}
      testID={control.id}
      icon={control.icon}
      size={glass ? 'sm' : 'md'}
      danger={glass && control.muted}
      onPress={control.onPress}
      insetCircle={{
        diameter: glass
          ? composerFieldControlSize.diameter
          : geometry.android.call,
        hitSize: geometry[platform].call,
        material: glass ? 'clear' : androidMaterial,
      }}
    />
  );
}
