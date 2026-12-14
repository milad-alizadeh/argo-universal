import { useSyncLayout } from '@legendapp/list/react-native';
import { motionDuration } from '@repo/kit/motion';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import {
  type JSX,
  type ReactNode,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform, View } from 'react-native';
import { Easing } from 'react-native-reanimated';
import {
  type ChangesItem,
  type DiffItem,
  isDiffItem,
} from '../../view/changes-items';
import type { OpenFiles } from './use-open-files';

interface Fold extends Motion {
  closing: Map<string, DiffItem>;
}

interface Motion {
  open: boolean;
  finish: () => void;
}

export type FileRow = ChangesItem & { motion?: Motion; content?: DiffItem };

/*
 * Keep only the closing file's content in its existing slots until it reaches zero.
 * The page sentinel leaves immediately so a fold never requests another page.
 */
function movingRows(
  items: ChangesItem[],
  folds: ReadonlyMap<string, Fold>,
): FileRow[] {
  if (!folds.size) return items;

  const closing = new Map<string, DiffItem>();

  for (const fold of folds.values())
    for (const [key, row] of fold.closing) closing.set(key, row);

  // With an empty first page the boundary itself is the only way to load content.
  const bodies = new Set<string>();

  for (const item of items)
    if (isDiffItem(item) && item.kind !== 'more') bodies.add(item.file.path);

  return items.map((item): FileRow => {
    const row = closing.get(item.key) ?? item;

    if (!isDiffItem(row)) return item;

    const motion = folds.get(row.file.path);

    if (!motion) return item;

    // A clipped body could put a distant page boundary in the viewport.
    if (row.kind === 'more')
      return bodies.has(row.file.path) ? { kind: 'gap', key: row.key } : item;

    return { ...row, motion, content: row };
  });
}

interface MovingFiles {
  items: FileRow[];
  setOpen: OpenFiles['setOpen'];
}

/*
 * iOS and Android fold at once, so the fold motion below runs on the web only.
 * A JS-driven height on every frame leaves the native list drawing rows at their old and new places.
 */
const nativeFoldsAtOnce = Platform.OS !== 'web';

// Only a press starts motion. Initial loads, pagination and restored folds keep their fixed sizes.
export function useFileFold(
  items: ChangesItem[],
  commit: OpenFiles['setOpen'],
): MovingFiles {
  const instant = useReducedMotionNow() || nativeFoldsAtOnce;
  const [folds, change] = useState(() => new Map<string, Fold>());
  const current = useRef(items);
  useLayoutEffect(() => {
    current.current = items;
  }, [items]);

  const setOpen = useCallback<OpenFiles['setOpen']>(
    (path, open) => {
      const closing = new Map<string, DiffItem>();

      if (!open && !instant) {
        for (const row of current.current)
          if (isDiffItem(row) && row.kind !== 'more' && row.file.path === path)
            closing.set(row.key, row);
      }

      const fold: Fold = {
        open,
        closing,
        finish: () =>
          change((active) => {
            if (active.get(path) !== fold) return active;
            const next = new Map(active);
            next.delete(path);

            return next;
          }),
      };

      change((active) => {
        const next = new Map(active);

        if (instant || (!open && !closing.size)) next.delete(path);
        else next.set(path, fold);

        return next;
      });
      commit(path, open);
    },
    [commit, instant],
  );

  const rows = useMemo(() => movingRows(items, folds), [items, folds]);

  return { items: rows, setOpen };
}

const ease = Easing.inOut(Easing.cubic);

const maxFrameMs = 33;

function animateFold(
  draw: (fraction: number) => void,
  finish: () => void,
): () => void {
  let previous = performance.now();
  let elapsed = 0;
  let frame = 0;

  const step = (): void => {
    // Mounting the next diff can take a frame. Don't skip the rest of the fold when it does.
    const now = performance.now();
    elapsed += Math.min(now - previous, maxFrameMs);
    previous = now;
    const time = Math.min(1, elapsed / motionDuration.frame);
    draw(ease(time));

    if (time < 1) frame = requestAnimationFrame(step);
    else finish();
  };

  frame = requestAnimationFrame(step);

  return (): void => cancelAnimationFrame(frame);
}

/*
 * Advance the clipping box and the list's row positions in the same commit.
 * A UI-thread height animation alone outruns the list and leaves gaps between files.
 */
function useFoldProgress(
  motion: Motion | undefined,
  measured: boolean,
): number {
  const [progress, setProgress] = useState(motion?.open ? 0 : 1);
  const current = useRef(progress);
  const syncLayout = useSyncLayout();
  const finish = motion?.finish;
  const open = motion?.open;

  useLayoutEffect(() => {
    if (finish) syncLayout();
  }, [finish, progress, syncLayout]);

  useLayoutEffect(() => {
    if (!finish) {
      current.current = 1;

      return;
    }

    if (!measured) return;

    const from = current.current;
    const to = open ? 1 : 0;

    return animateFold((fraction) => {
      current.current = from + (to - from) * fraction;
      setProgress(current.current);
    }, finish);
  }, [finish, measured, open]);

  return progress;
}

// Keep the body mounted when motion starts or ends so code and images aren't rebuilt mid-fold.
export function FoldingRow({
  motion,
  fixedHeight,
  children,
}: {
  motion?: Motion;
  fixedHeight?: number;
  children: ReactNode;
}): JSX.Element {
  const [measured, measure] = useState(0);
  const height = fixedHeight ?? measured;
  const progress = useFoldProgress(motion, height > 0);
  const initialHeight = motion?.open ? 0 : undefined;
  const size = height ? height * progress : initialHeight;

  return (
    <View
      className="overflow-hidden"
      pointerEvents={motion ? 'none' : 'auto'}
      aria-hidden={motion?.open === false}
      style={
        motion ? { height: size, minHeight: 1, opacity: progress } : undefined
      }
    >
      <View
        className={motion ? 'absolute inset-x-0 top-0' : 'shrink-0'}
        onLayout={
          fixedHeight === undefined
            ? ({ nativeEvent }) => measure(nativeEvent.layout.height)
            : undefined
        }
      >
        {children}
      </View>
    </View>
  );
}
