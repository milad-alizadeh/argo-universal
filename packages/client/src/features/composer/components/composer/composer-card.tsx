import {
  RichTextarea,
  SuggestionListHost,
} from '@repo/kit/primitives/controls/rich-textarea';
import type * as React from 'react';
import { View } from 'react-native';
import { useFollowUpSuggestion } from '../../hooks/use-follow-up-suggestion';
import type { CardLayout, TextLayout } from './composer-card-types';
import { ComposerSurface } from './composer-surface';
import { draftChanges, useSuggestionSources } from './composer-text-draft';
import { ComposerBottomTray } from './composer-trays';
import { ComposerVoiceGlow } from './composer-voice-glow';

/*
 * `min-h-0 shrink`, so the card gives height up to the room left above the keyboard rather than running on
 * past it. Inside the card the draft body shrinks; the toolbar keeps its height (#1529).
 */
function ComposerCard(layout: CardLayout): React.JSX.Element {
  const field = useComposerText(layout);
  const phone = !layout.wide;

  return <ComposerSurface layout={layout} field={field} phone={phone} />;
}

type MessageField = React.ComponentProps<typeof RichTextarea>;

function useComposerText(layout: TextLayout): MessageField {
  const suggestions = useSuggestionSources(layout.props);
  const followUp = useFollowUpSuggestion(layout.props, layout.inactive);

  return {
    ...textInputProps(layout),
    inlineSuggestion: followUp.inlineSuggestion,
    ref: layout.field.attach,
    suggestions,
  };
}

export const sessionMessagePlaceholder = 'Message the Agent';

function textInputProps(layout: Omit<TextLayout, 'field'>): MessageField {
  const { props, inactive, send, modifiedSend, wide } = layout;

  const placeholder =
    !wide && props.conversation?.kind === 'connecting'
      ? sessionMessagePlaceholder
      : (props.placeholder ?? '');

  return {
    accessibilityLabel: 'Message',
    autoFocus: !inactive,
    placeholder,
    value: props.draft.text,
    disabled: inactive,
    ...draftChanges(props),
    onSubmit: send,
    onModifiedSubmit: modifiedSend,
  };
}

export function ComposerControls(layout: CardLayout): React.JSX.Element {
  return (
    <View className="w-full min-h-0 shrink">
      <SuggestionListHost />
      <ComposerVoiceGlow
        active={
          layout.props.conversation?.kind === 'connecting' ||
          layout.props.conversation?.kind === 'connected'
        }
      >
        <ComposerCard {...layout} />
        <ComposerBottomTray {...layout} />
      </ComposerVoiceGlow>
    </View>
  );
}
