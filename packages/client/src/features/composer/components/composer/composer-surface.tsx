import { LiquidGlass } from '@repo/kit/primitives/content/liquid-glass';
import { RichTextarea } from '@repo/kit/primitives/controls/rich-textarea';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { Platform, Pressable, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { ComposerAttachments } from './composer-card-attachments';
import type { CardLayout } from './composer-card-types';
import { ComposerDraftScroll } from './composer-draft-scroll';
import { edgeOf, rimOf } from './composer-edge';
import { useComposerEdgeMotion } from './composer-edge-motion';
import { EdgeTypography } from './composer-edge-typography';
import { FollowUpAcceptance } from './composer-follow-up-acceptance';
import { ComposerToolbar } from './composer-toolbar';
import { ComposerTypography } from './composer-typography';

type MessageField = React.ComponentProps<typeof RichTextarea>;

type SurfaceProps = { layout: CardLayout; field: MessageField; phone: boolean };

type DraftProps = SurfaceProps & {
  insetStyle?: ReturnType<typeof useComposerEdgeMotion>['insetStyle'];
};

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
function ComposerText(props: DraftProps): React.JSX.Element {
  return (
    <View className="w-full min-h-0 shrink flex-row items-start">
      <View className="min-h-0 min-w-0 flex-1 shrink">
        {props.insetStyle && (
          <Animated.View style={props.insetStyle} className="shrink-0">
            <Pressable
              className="absolute inset-0"
              accessible={false}
              importantForAccessibility="no"
              disabled={props.field.disabled}
              onPress={props.layout.field.focus}
            />
          </Animated.View>
        )}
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

function AnimatedComposerEdge({
  open,
  motion,
}: {
  open: boolean;
  motion: ReturnType<typeof useComposerEdgeMotion>;
}): React.JSX.Element {
  return (
    <Animated.View
      className="shrink-0 overflow-hidden"
      style={motion.bandStyle}
      aria-hidden={!open}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      pointerEvents={open ? 'auto' : 'none'}
    >
      {motion.edge && (
        <View className="absolute inset-x-0 top-0" onLayout={motion.measure}>
          <EdgeTypography>{motion.edge}</EdgeTypography>
        </View>
      )}
    </Animated.View>
  );
}

// Keep the editor mounted across widths so crossing the breakpoint preserves keyboard focus.
function ComposerDraftBody(props: DraftProps): React.JSX.Element {
  const scrollWithParent =
    props.phone && props.layout.props.draft.attachments.length > 0;

  return (
    <ComposerDraftScroll followsCaret={scrollWithParent}>
      <ComposerAttachments {...props.layout} />
      <ComposerText {...props} field={{ ...props.field, scrollWithParent }} />
    </ComposerDraftScroll>
  );
}

export function ComposerSurface(props: SurfaceProps): React.JSX.Element {
  const edge = edgeOf(props.layout.props);
  const animated = props.phone && Platform.OS !== 'web';
  const motion = useComposerEdgeMotion(edge, animated);

  const field = {
    ...props.field,
    fieldClassName: cn(
      'px-4 wide:px-4.75 pb-2 type-body',
      animated || edge ? 'pt-1.5' : 'pt-3',
    ),
  };

  return (
    <LiquidGlass {...cardGlass}>
      {animated ? (
        <AnimatedComposerEdge open={Boolean(edge)} motion={motion} />
      ) : (
        edge && <EdgeTypography>{edge}</EdgeTypography>
      )}
      <ComposerDraftBody
        {...props}
        field={field}
        insetStyle={animated ? motion.insetStyle : undefined}
      />
      <ComposerTypography compact={props.phone}>
        <ComposerToolbar {...props.layout} />
      </ComposerTypography>
      {rimOf(props.layout.props)}
    </LiquidGlass>
  );
}
