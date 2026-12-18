import type * as React from 'react';
import {
  createContext,
  memo,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { View } from 'react-native';
import { withOccurrenceKeys } from '#kit/occurrence-keys';
import { cn } from '#kit/utils';
import { Text } from '#primitives/content/text';
import { gapClass, useSpacingStep } from '#primitives/layout/spacing';
import { syntaxRunsText } from '../../../code-text/syntax-run';
import { ScrollFadeView } from '../../../scroll-fade/scroll-fade';
import { syntaxRuns } from './code-highlight/syntax-runs';
import type { CodeProps } from './code-props';

type Hunk = NonNullable<CodeProps['diff']>[number];

type DiffLine = Hunk['lines'][number];

import { lineStyles } from './diff-lines';

interface HunksProps {
  hunks: readonly Hunk[];
  inline: boolean;
  // The file the hunks came from, whose extension decides the syntax colours.
  path?: string;
}

interface LineProps {
  line: DiffLine;
  inline: boolean;
  path?: string;
}

const lineNumberClassName = ({ inline }: LineProps): string =>
  cn('shrink-0 text-right', 'text-tertiary', inline ? 'w-7' : 'w-9');

const lineKey = (line: DiffLine): string => `${line.kind}:${line.text}`;

function LineNumber(props: LineProps): React.JSX.Element {
  return (
    <Text role="code" className={lineNumberClassName(props)}>
      {props.line.number ?? ''}
    </Text>
  );
}

function LineSign({ line }: LineProps): React.JSX.Element {
  const style = lineStyles[line.kind];

  return (
    <Text role="code" className={cn('w-5 shrink-0 text-center', style.color)}>
      {style.sign}
    </Text>
  );
}

/*
 * A hunk's lines are separate rows, so each is coloured on its own. A construct that runs past the
 * end of a line, such as a block comment, keeps its colour only as far as that line goes.
 */
function LineText({ line, path }: LineProps): React.JSX.Element {
  const runs = useMemo(() => syntaxRuns(line.text, path), [line.text, path]);

  return (
    <Text
      role="code"
      testID="diff-line"
      className={cn('shrink-0 pr-3', lineStyles[line.kind].color)}
      selectable
    >
      {runs === undefined ? line.text : syntaxRunsText(runs)}
    </Text>
  );
}

const diffLineStep = 5;

export function useDiffLineHeight(): number {
  return useSpacingStep(diffLineStep);
}

const diffHunkGap = 6;

// A line keeps its object as its hunk grows, so a long diff's next page or next frame of lines draws only the new ones.
const CodeLine = memo(function CodeLine(
  props: LineProps & { height: number },
): React.JSX.Element {
  const { background } = lineStyles[props.line.kind];

  return (
    <View
      className={cn('flex-row items-center', background)}
      style={{ height: props.height }}
    >
      <LineNumber {...props} />
      <LineSign {...props} />
      <LineText {...props} />
    </View>
  );
});

// A hunk already drawn keeps its identity, so drawing more lines or a fold's start and end redraw only the hunk that changed.
const DiffHunk = memo(function DiffHunk({
  hunk,
  inline,
  path,
  lineHeight,
}: {
  hunk: Hunk;
  lineHeight: number;
} & Omit<HunksProps, 'hunks'>): React.JSX.Element {
  return (
    <View>
      {withOccurrenceKeys(hunk.lines, lineKey).map(({ item: line, key }) => (
        <CodeLine
          key={key}
          line={line}
          inline={inline}
          path={path}
          height={lineHeight}
        />
      ))}
    </View>
  );
});

// Lines enough to fill a tall window, drawn when a diff mounts.
const firstLines = 80;

// Lines added on each frame after that, few enough to keep a scroll through them smooth.
const linesPerFrame = 40;

/*
 * True while something on screen is moving, such as a file folding in a list of diffs. A diff mounted meanwhile draws
 * only its first screen of lines, and the rest once the motion ends, so the motion keeps its frames.
 */
export const DiffLinesHeld = createContext(false);

const lineCount = (hunks: readonly Hunk[]): number =>
  hunks.reduce((count, hunk) => count + hunk.lines.length, 0);

function firstHunks(hunks: readonly Hunk[], limit: number): readonly Hunk[] {
  const drawn: Hunk[] = [];
  let room = limit;

  for (const hunk of hunks) {
    if (hunk.lines.length > room)
      return [...drawn, { ...hunk, lines: hunk.lines.slice(0, room) }];

    drawn.push(hunk);
    room -= hunk.lines.length;
  }

  return hunks;
}

/*
 * Mounting every line of a long diff at once held one frame for as long as the diff was long, so opening a file, or a
 * fold that brought the next file into view, stalled its motion. A diff draws its first screen at once and the rest a
 * few lines a frame, once nothing holds it.
 */
function useDrawnLines(total: number): number {
  // Never fewer than the first screen, so a diff that grows within it, such as a preview shown in full, draws at once.
  const [drawn, draw] = useState(firstLines);
  const [seen, see] = useState(total);
  const held = use(DiffLinesHeld);

  // A diff drawn in full that grows, as when its next page arrives, draws a screen of the new lines at once.
  if (total !== seen) {
    see(total);

    if (total > seen && drawn >= seen) draw(seen + firstLines);
  }

  useEffect(() => {
    if (held || drawn >= total) return;

    const frame = requestAnimationFrame(() =>
      draw((last) => last + linesPerFrame),
    );

    return (): void => cancelAnimationFrame(frame);
  }, [drawn, held, total]);

  return drawn;
}

// Until every line is drawn the list keeps the whole diff's height, so nothing below it moves.
function HunkList({ hunks, inline, path }: HunksProps): React.JSX.Element {
  const lineHeight = useDiffLineHeight();
  const contentHeight = useDiffContentHeight();
  const drawn = firstHunks(hunks, useDrawnLines(lineCount(hunks)));

  return (
    <View
      className={cn('min-w-full', gapClass[diffHunkGap])}
      style={drawn === hunks ? undefined : { minHeight: contentHeight(hunks) }}
    >
      {withOccurrenceKeys(drawn, (hunk) => hunk.header).map(
        ({ item: hunk, key }) => (
          <DiffHunk
            key={key}
            hunk={hunk}
            inline={inline}
            path={path}
            lineHeight={lineHeight}
          />
        ),
      )}
    </View>
  );
}

function VerticalScroll(props: {
  inline: boolean;
  children: ReactNode;
}): React.JSX.Element {
  const scroll = {
    fitContent: true,
    scrollEnabled: props.inline,
    testID: 'diff-scroll',
    className: props.inline ? 'max-h-75 wide:max-h-100' : undefined,
    // A diff that does not scroll on its own has no fade to clear, so its last line ends the block.
    contentContainerClassName: props.inline ? undefined : 'pb-0',
    surfaceClassName: 'bg-card',
  };

  return <ScrollFadeView {...scroll}>{props.children}</ScrollFadeView>;
}

export function DiffScroll(props: HunksProps): React.JSX.Element {
  return (
    <VerticalScroll inline={props.inline}>
      <ScrollFadeView
        horizontal
        className="min-w-0 grow-0 shrink-0"
        contentContainerClassName="min-w-full"
      >
        <HunkList {...props} />
      </ScrollFadeView>
    </VerticalScroll>
  );
}

// Non-inline diffs have one fixed-height row per line and a gap between hunks.
export function useDiffContentHeight(): (hunks: readonly Hunk[]) => number {
  const lineHeight = useDiffLineHeight();
  const hunkGap = useSpacingStep(diffHunkGap);

  return useCallback(
    (hunks) =>
      hunks.reduce(
        (height, hunk) => height + hunk.lines.length * lineHeight,
        0,
      ) +
      Math.max(0, hunks.length - 1) * hunkGap,
    [lineHeight, hunkGap],
  );
}
