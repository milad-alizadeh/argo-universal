import { type MeasuredLeaf, wholeLineCut } from './whole-line-cut';

// Asks one drawn leaf where it is; null when it cannot be measured.
export type AskLeaf = (onMeasured: (leaf: MeasuredLeaf | null) => void) => void;

function isMeasured(leaf: MeasuredLeaf | null): leaf is MeasuredLeaf {
  return leaf !== null;
}

/*
 * Where to cut content that runs past the limit: after the last line or block that fits whole.
 * Native answers a measure inside the call, so the cut is given before this returns and lands in the
 * commit that draws the content; the web answers later. A list places the next rows against a row's
 * first size, so a cut that waited a turn would move them after they were drawn.
 */
export function measuredCut(
  leaves: readonly AskLeaf[],
  limit: number,
  onCut: (cut: number) => void,
): void {
  const measured: (MeasuredLeaf | null)[] = [];

  const cutWhenAllMeasured = (): void => {
    if (measured.length === leaves.length)
      onCut(wholeLineCut(measured.filter(isMeasured), limit));
  };

  cutWhenAllMeasured();

  for (const ask of leaves)
    ask((leaf) => {
      measured.push(leaf);
      cutWhenAllMeasured();
    });
}
