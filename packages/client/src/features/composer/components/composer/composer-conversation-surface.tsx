import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { LiquidGlass } from '@repo/kit/primitives/content/liquid-glass';
import { RichTextarea } from '@repo/kit/primitives/controls/rich-textarea';
import { cn } from '@repo/kit/utils';
import { useContext, type ComponentProps, type JSX } from 'react';
import { View, type ViewProps } from 'react-native';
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
import { ComposerKeyboardField } from './composer-keyboard-field';
import { microphoneOf, speakerOf } from './composer-mute-buttons';
import { sendButtonAction } from './composer-primary-action';
import { ComposerAttachmentOrCancel } from './composer-queue-cancel';
import type { ComposerConversation } from './composer-types';

interface ConversationSurfaceProps {
  platform: 'ios' | 'android';
  ownsPrimary: boolean;
  keyboardOpen: boolean;
  callDiameter: number;
  onFieldLayout: ViewProps['onLayout'];
  layout: CardLayout;
  field: ComponentProps<typeof RichTextarea>;
  conversation: ComposerConversation | undefined;
}

const fadeDuration = 150;

const enter = FadeIn.duration(fadeDuration).reduceMotion(ReduceMotion.Never);

const geometry = {
  ios: {
    gapWidth: conversationControlGap,
    call: composerFieldControlSize.hitSize,
  },
  android: {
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

  const callDiameter = platform === 'ios' ? props.callDiameter : size.call;
  const trailingWidth =
    callDiameter + trailingSlots * (callDiameter + size.gapWidth);

  return (
    <View
      pointerEvents="box-none"
      className="w-full min-h-0 shrink flex-row items-end"
      style={platform === 'ios' ? { columnGap: size.gapWidth } : undefined}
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
    props.keyboardOpen ||
    (props.platform === 'ios' &&
      props.layout.props.draft.attachments.length > 0);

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
  const hasAttachments = layout.props.draft.attachments.length > 0;
  const measure =
    platform === 'ios' && !composing ? props.onFieldLayout : undefined;

  return (
    <ComposerDraftScroll followsCaret={hasAttachments}>
      <ComposerAttachments {...layout} />
      <ComposerKeyboardField
        rowHeight={geometry[platform].call}
        onFieldLayout={measure}
        leading={
          layout.props.queueEdit ? (
            <ComposerAttachmentOrCancel {...layout} />
          ) : (
            <ComposerActionsSheet {...layout} conversation />
          )
        }
        trailing={<ConversationDraftControls {...props} />}
      >
        <RichTextarea
          {...field}
          hideNativeText={platform === 'android' && !composing}
          scrollWithParent={hasAttachments}
        />
      </ComposerKeyboardField>
    </ComposerDraftScroll>
  );
}

function ConversationDraftControls({
  platform,
  layout,
  field,
  composing,
}: DraftProps): JSX.Element {
  return (
    <>
      <FollowUpAcceptance
        suggestion={field.inlineSuggestion}
        phone
        centered={platform === 'ios'}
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
    </>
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
          material: 'plain',
        }}
      />
    </Animated.View>
  );
}

function CallButtons({
  platform,
  conversation,
  layout,
  callDiameter,
}: ConversationSurfaceProps): JSX.Element {
  const size = geometry[platform];
  const diameter = platform === 'ios' ? callDiameter : size.call;

  const insetCircle = {
    diameter:
      platform === 'android' && conversation?.kind === 'start'
        ? composerFieldControlSize.diameter
        : diameter,
    hitSize: diameter,
    material: platform === 'ios' ? 'clear' : 'solid',
  } as const;

  return (
    <Animated.View
      entering={enter}
      pointerEvents="box-none"
      className="shrink-0 flex-row items-center"
      style={{ columnGap: size.gapWidth }}
    >
      {conversation?.kind === 'connected' && (
        <ConversationMute
          platform={platform}
          diameter={diameter}
          control={microphoneOf(conversation.mutes)}
        />
      )}
      {platform === 'ios' &&
        layout.wide &&
        conversation?.kind === 'connected' && (
          <ConversationMute
            platform={platform}
            diameter={diameter}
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
  diameter,
  control,
}: {
  platform: ConversationSurfaceProps['platform'];
  diameter: number;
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
        diameter,
        hitSize: diameter,
        material: glass ? 'clear' : androidMaterial,
      }}
    />
  );
}
