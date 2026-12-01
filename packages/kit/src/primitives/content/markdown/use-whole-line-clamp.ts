import type * as React from 'react';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, type LayoutChangeEvent, type View } from 'react-native';
import type { ClampLeaf, ClampLeafRegistry } from './clamp-leaves';
import { type AskLeaf, measuredCut } from './measured-cut';

type ContentView = React.ComponentRef<typeof View>;

function measuredLineHeight(leaf: ClampLeaf): number | undefined {
  if (Platform.OS === 'web' && leaf.isText && leaf.node instanceof Element) {
    const height = Number.parseFloat(getComputedStyle(leaf.node).lineHeight);

    if (Number.isFinite(height)) return height;
  }

  return leaf.lineHeight;
}

// The web's `measure` and `measureLayout` answer a task later, after the screen has drawn; the element's own box is read in place.
function drawnBox(
  node: ClampLeaf['node'] | ContentView | null,
): DOMRect | undefined {
  return Platform.OS === 'web' && node instanceof Element
    ? node.getBoundingClientRect()
    : undefined;
}

const askLeaf =
  (leaf: ClampLeaf, content: ContentView): AskLeaf =>
  (onMeasured) => {
    const box = drawnBox(leaf.node);
    const contentBox = drawnBox(content);

    if (box && contentBox) {
      onMeasured({
        y: box.top - contentBox.top,
        height: box.height,
        lineHeight: measuredLineHeight(leaf),
      });

      return;
    }

    leaf.node.measureLayout(
      content,
      // measureLayout reports the leaf's left, top, width and height.
      (...[_left, top = 0, _width, height = 0]: number[]) =>
        onMeasured({ y: top, height, lineHeight: measuredLineHeight(leaf) }),
      () => onMeasured(null),
    );
  };

export interface WholeLineClamp {
  leafRegistry: ClampLeafRegistry;
  content: React.RefObject<ContentView | null>;
  onContentLayout: (event: LayoutChangeEvent) => void;
  // Bound every layout until a cut is measured, then cut at the last whole line that fits.
  clipHeight: number | undefined;
  overflowing: boolean;
}

// The limit, when content of this height runs past it.
function passedLimit(
  height: number,
  limit: number | undefined,
): number | undefined {
  return limit !== undefined && height > limit + 1 ? limit : undefined;
}

type ClipOnLayout = Pick<
  WholeLineClamp,
  'onContentLayout' | 'clipHeight' | 'overflowing'
>;

type Leaves = React.RefObject<Set<ClampLeaf>>;

type Content = React.RefObject<ContentView | null>;

interface ClampedContent {
  leaves: Leaves;
  content: Content;
  // What the content draws, which its height follows.
  drawn: React.ReactNode;
}

interface CutMeasure {
  leaves: Leaves;
  content: Content;
  passed: number | undefined;
  onCut: (cut: number) => void;
}

// Starts measuring the cut and returns how to drop it once the content or limit changes again.
function measureCut(measure: CutMeasure): (() => void) | undefined {
  const { passed, onCut } = measure;
  const view = measure.content.current;

  if (passed === undefined || !view) return;
  let latest = true;
  const leaves = [...measure.leaves.current].map((leaf) => askLeaf(leaf, view));
  measuredCut(leaves, passed, (cut) => {
    if (latest) onCut(cut);
  });

  return (): void => {
    latest = false;
  };
}

function readHeight(
  view: ContentView | null,
  onHeight: (height: number) => void,
): void {
  const box = drawnBox(view);

  if (box) onHeight(box.height);
  else
    view?.measure((...[_x, _y, _width, measured = 0]: number[]) =>
      onHeight(measured),
    );
}

type MeasureContent = (height: number) => void;

// Given the content's height, measures where to cut it, or lifts the cut when it fits. A cut measured for an earlier height or limit is dropped.
function useCutForHeight(
  limit: number | undefined,
  leaves: Leaves,
  content: Content,
): [number | undefined, MeasureContent] {
  const [cut, setCut] = useState<number>();
  const dropEarlier = useRef<(() => void) | null>(null);

  const measure = useCallback<MeasureContent>(
    (height) => {
      const passed = passedLimit(height, limit);

      dropEarlier.current?.();

      if (passed === undefined) setCut(undefined);

      dropEarlier.current =
        measureCut({ passed, leaves, content, onCut: setCut }) ?? null;
    },
    [limit, leaves, content],
  );

  return [limit === undefined ? undefined : cut, measure];
}

/*
 * A recycled prompt must not contribute its full expanded height while the line measurements arrive. A list
 * places the next rows against a row's first size, so the height and the cut are read together in the commit
 * that draws the content, and the cut lands before the screen draws. The content is read again when what it
 * draws or its limit changes; a width that changes its height arrives by onLayout.
 */
function useClipOnLayout(
  limit: number | undefined,
  { leaves, content, drawn }: ClampedContent,
): ClipOnLayout {
  const [cut, measure] = useCutForHeight(limit, leaves, content);

  useLayoutEffect(() => {
    if (limit !== undefined) readHeight(content.current, measure);
  }, [limit, measure, content, drawn]);

  const onContentLayout = useCallback(
    (event: LayoutChangeEvent) => measure(event.nativeEvent.layout.height),
    [measure],
  );

  return {
    onContentLayout,
    // Until a cut is measured the content is held to the limit, with the 1px slack `passedLimit` allows so a block that fits is never shaved: a first layout can report one line before the real height arrives, and an unbounded frame would draw the content at full height meanwhile.
    clipHeight: cut ?? (limit === undefined ? undefined : limit + 1),
    overflowing: cut !== undefined,
  };
}

function addLeaf(leaves: Leaves, leaf: ClampLeaf): () => void {
  leaves.current.add(leaf);

  return () => {
    leaves.current.delete(leaf);
  };
}

function useLeafRegistry(
  leaves: Leaves,
  bodyLineDrawn: (height: number) => void,
): ClampLeafRegistry {
  return useMemo(
    () => ({ register: (leaf) => addLeaf(leaves, leaf), bodyLineDrawn }),
    [leaves, bodyLineDrawn],
  );
}

export interface ClampLines {
  lines: number | undefined;
  // The height of a body line as styled, until a line is drawn.
  lineHeight: number | undefined;
  children: React.ReactNode;
}

// Clamps markdown to at most `lines` body lines, cutting after the last line or block that fits whole.
export function useWholeLineClamp({
  lines,
  lineHeight,
  children,
}: ClampLines): WholeLineClamp {
  const [drawnLine, setDrawnLine] = useState<number>();
  const leaves = useRef(new Set<ClampLeaf>());
  const content = useRef<ContentView>(null);
  const limit = clampLimit(drawnLine ?? lineHeight, lines);
  const clip = useClipOnLayout(limit, { leaves, content, drawn: children });

  return {
    leafRegistry: useLeafRegistry(leaves, setDrawnLine),
    content,
    ...clip,
  };
}

function clampLimit(
  lineHeight: number | undefined,
  lines: number | undefined,
): number | undefined {
  return lineHeight === undefined || lines === undefined
    ? undefined
    : lineHeight * lines;
}
