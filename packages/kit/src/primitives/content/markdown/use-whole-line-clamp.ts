import type * as React from 'react';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, type LayoutChangeEvent, type View } from 'react-native';
import {
  type ClampLeaf,
  type ClampLeafRegistry,
  useLineHeight,
} from './clamp-leaves';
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
function drawnBox(node: unknown): DOMRect | undefined {
  return Platform.OS === 'web' && node instanceof Element
    ? node.getBoundingClientRect()
    : undefined;
}

const askLeaf =
  (leaf: ClampLeaf, content: ContentView): AskLeaf =>
  (onMeasured) => {
    const box = drawnBox(leaf.node);
    const within = drawnBox(content);

    if (box && within) {
      onMeasured({
        y: box.top - within.top,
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

interface MeasuredContent {
  leaves: Leaves;
  content: Content;
  height: number;
}

interface CutMeasure extends Omit<MeasuredContent, 'height'> {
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

// Measures the cut whenever the content or the limit changes, in a layout effect: every platform answers inside it, so the cut lands before the screen draws. A cut measured for an earlier content or limit is dropped.
function useMeasuredCut(
  passed: number | undefined,
  { leaves, content, height }: MeasuredContent,
): number | undefined {
  const [cut, setCut] = useState<number>();
  useLayoutEffect(
    () => measureCut({ passed, leaves, content, onCut: setCut }),
    [passed, height, leaves, content],
  );

  return passed === undefined ? undefined : cut;
}

// A list places the next rows against a row's first size, so the height is read in the commit that draws the content; a later change still arrives by onLayout. The effect has no dependencies because any render may change the content's height; a height that did not change sets nothing.
function useLayoutHeight(
  content: Content,
): [number, (event: LayoutChangeEvent) => void] {
  const [height, setHeight] = useState(0);

  useLayoutEffect(() => {
    const box = drawnBox(content.current);

    if (box) {
      setHeight(box.height);

      return;
    }

    content.current?.measure((...[_x, _y, _width, measured = 0]: number[]) =>
      setHeight(measured),
    );
  });

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setHeight(event.nativeEvent.layout.height);
  }, []);

  return [height, onLayout];
}

// A recycled prompt must not contribute its full expanded height while the line measurements arrive.
function useClipOnLayout(
  limit: number | undefined,
  leaves: Leaves,
  content: Content,
): ClipOnLayout {
  const [height, onContentLayout] = useLayoutHeight(content);
  const passed = passedLimit(height, limit);
  const cut = useMeasuredCut(passed, { leaves, content, height });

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

// Clamps markdown to at most `lines` body lines, cutting after the last line or block that fits whole.
export function useWholeLineClamp(lines: number | undefined): WholeLineClamp {
  const styled = useLineHeight('body');
  const [drawn, setDrawn] = useState<number>();
  const leaves = useRef(new Set<ClampLeaf>());
  const content = useRef<ContentView>(null);
  const limit = clampLimit(drawn ?? styled, lines);
  const clip = useClipOnLayout(limit, leaves, content);

  return { leafRegistry: useLeafRegistry(leaves, setDrawn), content, ...clip };
}

function clampLimit(
  lineHeight: number | undefined,
  lines: number | undefined,
): number | undefined {
  return lineHeight === undefined || lines === undefined
    ? undefined
    : lineHeight * lines;
}
