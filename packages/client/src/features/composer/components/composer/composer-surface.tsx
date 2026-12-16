import { LiquidGlass } from '@repo/kit/primitives/content/liquid-glass';
import { RichTextarea } from '@repo/kit/primitives/controls/rich-textarea';
import type * as React from 'react';
import { createContext, useContext } from 'react';
import { Platform, View } from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { ComposerFeedBlur } from '#lib/product/composer-cover';
import { ComposerAttachments } from './composer-card-attachments';
import type { CardLayout } from './composer-card-types';
import { phoneComposerBarHeight } from './composer-control-sizes';
import { ConversationComposerSurface } from './composer-conversation-surface';
import { ComposerDraftScroll } from './composer-draft-scroll';
import { conversationIsOpenHere } from './composer-edge';
import { FollowUpAcceptance } from './composer-follow-up-acceptance';
import {
  NativeConversationActions,
  useNativeConversationActionsAvailable,
} from './composer-native-conversation-actions';
import { ComposerToolbar } from './composer-toolbar';
import { ComposerTypography } from './composer-typography';

type MessageField = React.ComponentProps<typeof RichTextarea>;

type SurfaceProps = { layout: CardLayout; field: MessageField; phone: boolean };

const cardGlass = {
  // The web's card shares its trays' and the glass sidebar's radius; a phone keeps its sheet's.
  corners: Platform.OS === 'web' ? 'container' : 'sheet',
  interactive: true,
  className: 'w-full min-h-0 shrink z-10',
} as const;

/*
 * The Follow-up suggestion is the empty field's placeholder on every platform. The web accepts it with Tab; a
 * phone has no Tab, so its key sits at the end of the text row.
 */
function ComposerText(props: SurfaceProps): React.JSX.Element {
  return (
    <View className="w-full min-h-0 shrink flex-row items-start">
      <View className="min-h-0 min-w-0 flex-1 shrink">
        <RichTextarea {...props.field} />
      </View>
      <FollowUpAcceptance {...acceptanceProps(props)} />
    </View>
  );
}

const acceptanceProps = ({
  layout,
  field,
  phone,
}: SurfaceProps): React.ComponentProps<typeof FollowUpAcceptance> => ({
  suggestion: field.inlineSuggestion,
  phone,
  onAccept: layout.field.insertWord,
});

// Keep the editor mounted across widths so crossing the breakpoint preserves keyboard focus.
function ComposerDraftBody(props: SurfaceProps): React.JSX.Element {
  const scrollWithParent =
    props.phone && props.layout.props.draft.attachments.length > 0;

  return (
    <ComposerDraftScroll followsCaret={scrollWithParent}>
      <ComposerAttachments {...props.layout} />
      <ComposerText {...props} field={{ ...props.field, scrollWithParent }} />
    </ComposerDraftScroll>
  );
}

export const ConversationComposerPreview = createContext<
  'ios' | 'android' | 'web' | undefined
>(undefined);

export function ComposerSurface(props: SurfaceProps): React.JSX.Element {
  const preview = useContext(ConversationComposerPreview);
  const platform = preview ?? Platform.OS;
  const nativeGlass = useNativeConversationActionsAvailable();
  const nativeActions = platform === 'ios' && !preview && nativeGlass;

  if (platform !== 'ios' && platform !== 'android')
    return <StandardComposerSurface {...props} />;

  return (
    <MobileComposerSurface
      {...props}
      platform={platform}
      nativeActions={nativeActions}
    />
  );
}

function MobileComposerSurface(
  props: SurfaceProps & {
    platform: 'ios' | 'android';
    nativeActions: boolean;
  },
): React.JSX.Element {
  // A call open here keeps the Composer's size: the keyboard opens over it without resizing it.
  const keyboardOpen =
    useKeyboardState((state) => state.isVisible) &&
    !conversationIsOpenHere(props.layout.props.conversation);

  /*
   * The field and the circles beside it take their height from the one bar constant rather than from the field's
   * own layout. Measuring it put a React Native height on SwiftUI's glass row, so a fraction of a point between
   * the two drew the circles off the field's baseline (#3272).
   */
  return (
    <View className="relative w-full min-h-0 shrink">
      {props.nativeActions && (
        <NativeConversationActions
          layout={props.layout}
          diameter={phoneComposerBarHeight}
          expanded={
            keyboardOpen || props.layout.props.draft.attachments.length > 0
          }
        />
      )}
      <ConversationComposerSurface
        {...props}
        keyboardOpen={keyboardOpen}
        conversation={props.layout.props.conversation}
        ownsPrimary={props.nativeActions}
      />
    </View>
  );
}

function StandardComposerSurface(props: SurfaceProps): React.JSX.Element {
  const field = {
    ...props.field,
    fieldClassName: 'px-4 wide:px-4.75 pb-2 pt-3 type-body',
  };

  return (
    <LiquidGlass {...cardGlass} clear={props.phone}>
      {useContext(ComposerFeedBlur)}
      <ComposerDraftBody {...props} field={field} />
      <ComposerTypography compact={props.phone}>
        <ComposerToolbar {...props.layout} />
      </ComposerTypography>
    </LiquidGlass>
  );
}
