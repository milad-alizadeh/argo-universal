import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { LiquidGlass } from '@repo/kit/primitives/content/liquid-glass';
import { RichTextarea } from '@repo/kit/primitives/controls/rich-textarea';
import { cn } from '@repo/kit/utils';
import {
  useContext,
  type ComponentProps,
  type JSX,
  type ReactNode,
} from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { ComposerFeedBlur } from '#lib/product/composer-cover';
import {
  ComposerAgentModelControl,
  ComposerModeControl,
} from '../composer-configuration/composer-configuration';
import { ComposerStatusControls } from '../composer-status/composer-status';
import { ComposerActionsSheet } from './composer-actions-sheet';
import { ComposerAndroidCallSlot } from './composer-android-call-slot';
import { CallButtons } from './composer-call-buttons';
import { ComposerAttachments } from './composer-card-attachments';
import type { CardLayout } from './composer-card-types';
import { conversationHasDraft } from './composer-conditions';
import {
  composerFieldControlSize,
  conversationControlGap,
  conversationControlFadeDuration,
} from './composer-control-sizes';
import { ComposerCallPointer } from './composer-conversation-pointer';
import { ComposerDraftScroll } from './composer-draft-scroll';
import { conversationIsOpenHere } from './composer-edge';
import { FollowUpAcceptance } from './composer-follow-up-acceptance';
import { ComposerKeyboardField } from './composer-keyboard-field';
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

// Send, Stop, the voice button and the pointer are round and see-through, so the field's glass shows through them.
const fieldControl = {
  ...composerFieldControlSize,
  material: 'outline',
} as const;

const enter = FadeIn.duration(conversationControlFadeDuration).reduceMotion(
  ReduceMotion.Never,
);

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

// A call open here with nothing written: End and the microphone stand beside the field.
export const callStandsBesideField = (layout: CardLayout): boolean =>
  conversationIsOpenHere(layout.props.conversation) &&
  !conversationHasDraft(layout.props.draft);

/*
 * The field's own primary control is Send, Stop, the voice button or the pointer to a call elsewhere, so typing
 * swaps one glyph for another and the field keeps its size. Only a call open here, with nothing written, stands
 * outside the field: End and the microphone come out of it.
 */
export function ConversationComposerSurface(
  props: ConversationSurfaceProps,
): JSX.Element {
  const { platform, layout, conversation } = props;
  const size = geometry[platform];

  const callOutside = callStandsBesideField(layout);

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
      <ConversationField {...props} primaryInField={!callOutside} />
      {platform === 'android' ? (
        <ComposerAndroidCallSlot
          open={callOutside}
          width={trailingWidth + size.gapWidth}
          duration={conversationControlFadeDuration}
        >
          <CallButtons {...props} diameter={callDiameter} gap={size.gapWidth} />
        </ComposerAndroidCallSlot>
      ) : (
        callOutside &&
        (props.ownsPrimary ? (
          <View pointerEvents="none" style={{ width: trailingWidth }} />
        ) : (
          <CallButtons {...props} diameter={callDiameter} gap={size.gapWidth} />
        ))
      )}
    </View>
  );
}

type DraftProps = ConversationSurfaceProps & { primaryInField: boolean };

/*
 * On iOS the field is the same Liquid Glass as the mute and End beside it. The Feed blur still measures the card for
 * the Feed's fade, but draws nothing here: its half-height band would make the field a different material.
 */
const hiddenBlur = { ...StyleSheet.absoluteFill, opacity: 0 };

function FieldBlur({ platform }: Pick<DraftProps, 'platform'>): ReactNode {
  const blur = useContext(ComposerFeedBlur);

  if (platform !== 'ios') return blur;

  return (
    <View pointerEvents="none" style={hiddenBlur}>
      {blur}
    </View>
  );
}

// Android's field lets the Feed show through once it holds Send: while the person writes, or with no call to start.
const androidTranslucent = ({ layout, primaryInField }: DraftProps): boolean =>
  conversationHasDraft(layout.props.draft) ||
  (primaryInField &&
    layout.sendState !== 'conversation' &&
    !layout.callPointer);

function ConversationField(props: DraftProps): JSX.Element {
  const expanded =
    props.keyboardOpen ||
    (props.platform === 'ios' &&
      props.layout.props.draft.attachments.length > 0);

  const content = (
    <>
      <FieldBlur platform={props.platform} />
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
          (androidTranslucent(props) ? 'bg-card/80' : 'bg-card'),
      )}
    >
      {props.platform === 'ios' && !props.ownsPrimary ? (
        <LiquidGlass corners={expanded ? 'sheet' : 'pill'}>
          {content}
        </LiquidGlass>
      ) : (
        content
      )}
    </View>
  );
}

function ConversationDraft(props: DraftProps): JSX.Element {
  const { platform, layout, field, primaryInField } = props;
  const hasAttachments = layout.props.draft.attachments.length > 0;

  // Measured while empty, at one line: the call's buttons take its height.
  const measure =
    platform === 'ios' && !conversationHasDraft(layout.props.draft)
      ? props.onFieldLayout
      : undefined;

  return (
    <ComposerDraftScroll followsCaret={hasAttachments}>
      <ComposerAttachments {...layout} />
      <ComposerKeyboardField
        rowHeight={geometry[platform].call}
        expandsWithKeyboard={!callStandsBesideField(layout)}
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
          hideNativeText={platform === 'android' && !primaryInField}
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
  primaryInField,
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
      {primaryInField && layout.callPointer ? (
        <ComposerCallPointer
          elsewhere={layout.callPointer}
          inset
          insetCircle={fieldControl}
        />
      ) : (
        (platform === 'android' || primaryInField) && (
          <ConversationSend
            platform={platform}
            layout={layout}
            visible={primaryInField}
          />
        )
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
      <IconButton {...action} insetCircle={fieldControl} />
    </Animated.View>
  );
}
