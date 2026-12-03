import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { LiquidGlass } from '@repo/kit/primitives/content/liquid-glass';
import { RichTextarea } from '@repo/kit/primitives/controls/rich-textarea';
import { cn } from '@repo/kit/utils';
import { useContext, type ComponentProps, type JSX } from 'react';
import { View } from 'react-native';
import { ComposerFeedBlur } from '#lib/product/composer-cover';
import { ComposerAgentModelControl } from '../composer-configuration/agent-model-control';
import { ComposerActionsSheet } from './composer-actions-sheet';
import { ComposerAttachments } from './composer-card-attachments';
import type { CardLayout } from './composer-card-types';
import { ConnectingRing } from './composer-connecting-ring';
import { ComposerDraftScroll } from './composer-draft-scroll';
import { FollowUpAcceptance } from './composer-follow-up-acceptance';
import { microphoneOf } from './composer-mute-buttons';
import { sendButtonAction } from './composer-primary-action';
import type { ComposerConversation } from './composer-types';

interface ConversationSurfaceProps {
  platform: 'ios' | 'android';
  layout: CardLayout;
  field: ComponentProps<typeof RichTextarea>;
  conversation: Extract<
    ComposerConversation,
    { kind: 'connecting' | 'connected' }
  >;
}

const geometry = {
  ios: {
    field: 'min-h-[46px] pl-0.5 pr-[1px]',
    gap: 'gap-1.5',
    call: 46,
    send: 34,
  },
  android: {
    field: 'min-h-12 pl-0.5 pr-0.5',
    gap: 'gap-2',
    call: 48,
    send: 36,
  },
} as const;

export function ConversationComposerSurface(
  props: ConversationSurfaceProps,
): JSX.Element {
  const { platform, layout, field, conversation } = props;
  const size = geometry[platform];
  const blur = useContext(ComposerFeedBlur);
  const glass = platform === 'ios';
  const composing =
    layout.sendState !== 'end' && layout.sendState !== 'connecting';
  const action = sendButtonAction(layout, false);
  const { configuration, status, draft } = layout.props;
  const hasAttachments = draft.attachments.length > 0;

  return (
    <View className={cn('w-full min-h-0 shrink flex-row items-end', size.gap)}>
      <LiquidGlass
        corners="pill"
        glass={glass}
        clear
        className="min-h-0 min-w-0 flex-1 shrink"
        fallbackClassName="border border-border bg-card"
      >
        {blur}
        <ComposerDraftScroll followsCaret={hasAttachments}>
          <ComposerAttachments {...layout} />
          <View
            testID="conversation-message-field"
            className={cn('min-w-0 flex-row items-center', size.field)}
          >
            <ComposerActionsSheet {...layout} conversation />
            <View className="min-w-0 flex-1">
              <RichTextarea
                {...field}
                fieldClassName="type-body py-2"
                scrollWithParent={hasAttachments}
              />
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
            {composing && (
              <View className="mr-1.5">
                <IconButton
                  {...action}
                  insetCircle={{
                    diameter: size.send,
                    hitSize: 44,
                    material: 'solid',
                  }}
                />
              </View>
            )}
          </View>
        </ComposerDraftScroll>
      </LiquidGlass>
      {!composing && (
        <View className={cn('shrink-0 flex-row items-center', size.gap)}>
          {conversation.kind === 'connected' && (
            <ConversationMicrophone
              platform={platform}
              conversation={conversation}
            />
          )}
          <View>
            <IconButton
              {...action}
              size={glass ? 'sm' : 'md'}
              insetCircle={{ diameter: size.call, material: 'solid' }}
            />
            {layout.sendState === 'connecting' && <ConnectingRing centered />}
          </View>
        </View>
      )}
    </View>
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
