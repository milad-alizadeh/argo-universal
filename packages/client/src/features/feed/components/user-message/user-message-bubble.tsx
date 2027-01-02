import { useSyncLayout } from '@legendapp/list/react-native';
import {
  Markdown,
  type MarkdownProps,
} from '@repo/kit/primitives/content/markdown';
import { Text } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { useLayoutEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { transcriptStyle } from '../transcript/transcript-style';

const clampedLines = 4;

/*
 * A phone's Feed places the next rows against a row's first height, and a clamp only knows its height after it has
 * measured its lines. So a prompt is read whole on iOS and Android, with no Show more, and its height is the one it
 * is first laid out with. The web's list measures before it paints, and keeps the clamp.
 */
const clampsPrompts = Platform.OS === 'web';

// "Show more" lands a layout after the bubble, which Legend List on the web misses until it next measures every row, so the Feed tells it.
function useSyncLayoutWhenClampChanges(clamped: boolean): void {
  const syncLayout = useSyncLayout();
  const syncedClamped = useRef<boolean | null>(null);
  useLayoutEffect(() => {
    if (syncedClamped.current === clamped) return;
    syncedClamped.current = clamped;
    syncLayout();
  }, [clamped, syncLayout]);
}

function ShowMore({ onPress }: { onPress: () => void }): React.JSX.Element {
  return (
    <Pressable role="button" onPress={onPress}>
      <Text role="body" className="font-sans text-muted-foreground">
        Show more
      </Text>
    </Pressable>
  );
}

/*
 * A bubble stops growing at a readable measure rather than at a share of the column, so a wide Feed
 * does not stretch every prompt to the same block. The outer cap keeps the column's share on a phone
 * and in narrow panes inside a wide window (such as the Inspector), leaving the gutter that tells
 * your message from the Agent's and stopping the bubble from overflowing.
 */
const bubbleFrameClassName = 'min-w-0 max-w-7/10';

const bubbleClassName =
  'min-w-0 max-w-full wide:max-w-lg wrap-anywhere gap-0.5 rounded-2xl bg-foreground/4 dark:bg-foreground/8 px-3.5 py-2.5 wide:px-3 wide:py-2';

interface BubbleProps {
  text: string;
  // The words are still being said (a Conversation's transcript), so they are drawn as a partial.
  partial?: boolean;
  // Every line shows, with no Show more: what the person said on a Conversation is read whole.
  unclamped?: boolean;
}

export function UserMessageBubble({
  text,
  partial = false,
  unclamped = false,
}: BubbleProps): React.JSX.Element {
  const { clamped, expand, markdown } = useBubbleExpansion(
    partial,
    unclamped || !clampsPrompts,
  );

  return (
    <View className={bubbleFrameClassName}>
      <View className={bubbleClassName}>
        <Markdown text={text} selectable="text" {...markdown} />
        {clamped && <ShowMore onPress={expand} />}
      </View>
    </View>
  );
}

interface BubbleExpansion {
  clamped: boolean;
  expand: () => void;
  markdown: Pick<
    MarkdownProps,
    'numberOfLines' | 'onOverflowChange' | 'tone' | 'streaming'
  >;
}

function useBubbleExpansion(
  partial: boolean,
  unclamped: boolean,
): BubbleExpansion {
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const whole = expanded || unclamped;
  const clamped = !whole && overflowing;
  useSyncLayoutWhenClampChanges(clamped);

  return {
    clamped,
    expand: () => setExpanded(true),
    markdown: {
      ...transcriptStyle(partial),
      numberOfLines: whole ? undefined : clampedLines,
      // A bubble that never clamps has no overflow to measure.
      onOverflowChange: unclamped ? undefined : setOverflowing,
    },
  };
}
