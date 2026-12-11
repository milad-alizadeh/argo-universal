import type { PropsWithChildren, ReactElement, ReactNode } from 'react';
import { createContext, useContext, useLayoutEffect } from 'react';
import { View, type ViewStyle } from 'react-native';
import { ClampLeaves, useLineHeight } from './clamp-leaves';
import { useWholeLineClamp, type WholeLineClamp } from './use-whole-line-clamp';
import { wholeLineClip } from './whole-line-clip';

interface ClampProps {
  children: ReactNode;
  lines?: number;
  onOverflowChange?: (overflowing: boolean) => void;
}

// With no limit and nobody asking about overflow there is nothing to measure, which would draw each message again once it has laid out, and again as it streams. A caller that asks keeps this tree when it lifts the limit, so "Show more" doesn't redraw the message from nothing.
export function MarkdownClamp(props: ClampProps): ReactNode {
  if (props.lines === undefined && !props.onOverflowChange)
    return props.children;

  return <LineClamp {...props} />;
}

// A body line's styled height, read above the clamps that count their lines in it; null where nothing has read it.
const ClampLineHeight = createContext<number | null | undefined>(null);

// Reads a body line's height once for every clamped message under it. Resolving a class reads the page's styles and draws its component twice, too much for each row a list draws again as it scrolls.
export function MarkdownClampLineHeight({
  children,
}: PropsWithChildren): ReactElement {
  return (
    <ClampLineHeight value={useLineHeight('body')}>{children}</ClampLineHeight>
  );
}

function LineClamp(props: ClampProps): ReactElement {
  const lineHeight = useContext(ClampLineHeight);

  return lineHeight === null ? (
    <StyledLineClamp {...props} />
  ) : (
    <MeasuredLineClamp {...props} lineHeight={lineHeight} />
  );
}

// A clamp with nothing above it that read the line height reads its own.
function StyledLineClamp(props: ClampProps): ReactElement {
  return <MeasuredLineClamp {...props} lineHeight={useLineHeight('body')} />;
}

function MeasuredLineClamp({
  lines,
  lineHeight,
  onOverflowChange,
  children,
}: ClampProps & { lineHeight: number | undefined }): ReactElement {
  const clamp = useWholeLineClamp({ lines, lineHeight, children });
  const { overflowing } = clamp;

  // Told before the screen draws, so a "Show more" the caller adds lands in the same frame as the clamp.
  useLayoutEffect(
    () => onOverflowChange?.(overflowing),
    [overflowing, onOverflowChange],
  );

  return <ClampFrame {...clamp}>{children}</ClampFrame>;
}

type ContentProps = WholeLineClamp & { children: ReactNode };

function ClampFrame(props: ContentProps): ReactElement {
  return (
    <View className="max-w-full" style={clipStyle(props.clipHeight)}>
      <ClampContent {...props} />
    </View>
  );
}

function ClampContent(props: ContentProps): ReactElement {
  const { content, onContentLayout, leafRegistry, children } = props;

  return (
    <View ref={content} onLayout={onContentLayout} className="max-w-full">
      <ClampLeaves.Provider value={leafRegistry}>
        {children}
      </ClampLeaves.Provider>
    </View>
  );
}

const clipStyle = (height: number | undefined): ViewStyle | undefined =>
  height === undefined ? undefined : wholeLineClip(height);
