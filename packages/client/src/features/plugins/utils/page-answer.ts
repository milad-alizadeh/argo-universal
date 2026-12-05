import type { DrawnTree } from '@repo/contracts/plugins/page-address';
import {
  treeAfter,
  type DrawAnswer,
  type DrawPacing,
  type HashedTree,
} from '@repo/contracts/plugins/page-draw';
import {
  liveTreeAfter,
  type LiveTree,
} from '@repo/contracts/plugins/page-live';
import type { WireNode } from '@repo/contracts/plugins/wire';
import type { Query } from '@tanstack/react-query';

/*
 * The last tree drawn at an address. An optimistic patch clears its hash so the next answer is a whole tree.
 * A live subscription's failure pauses follows until the Loader draws again.
 */
export type KeptPage = {
  ok: true;
  hash?: string;
  liveFailure?: string;
} & DrawnTree<WireNode> &
  DrawPacing;

// A page with no paged list shows none of its pages, but its draw still asks for one.
export const shownOf = (kept: KeptPage | undefined): number =>
  Math.max(1, kept?.pages ?? 1);

export class PageDrawError extends Error {}

// What the App keeps after an answer, the drawn tree rebuilt from the kept one as the Contracts say.
export function keptAfter(
  before: KeptPage | undefined,
  answer: DrawAnswer,
): KeptPage {
  if (answer.kind === 'failed') throw new PageDrawError(answer.error);

  const tree = treeAfter(hashedOf(before), answer);
  const { pages, every, live } = answer;
  const shown = { pages, ...pacing({ every, live }) };

  if (!tree)
    throw new PageDrawError(
      'The page answered for a tree the App does not keep',
    );

  return sameOrNew(before, tree, shown);
}

/*
 * What the App keeps after a live page's answer, or undefined when it builds on a tree the App does not keep,
 * so the App asks for the whole tree again.
 */
export function liveAfter(
  before: KeptPage | undefined,
  answer: LiveTree,
): KeptPage | undefined {
  const tree = liveTreeAfter(hashedOf(before), answer);

  // A live page has no paged list.
  return tree && sameOrNew(before, tree, { pages: 0, live: true });
}

// Whether the answer is a live page's tree, which only its subscription draws.
export const isLive = (answer: KeptPage | undefined): boolean =>
  answer?.live === true && answer.liveFailure === undefined;

/*
 * A tree draws again on the interval its last answer names, and a live tree only from its subscription, so
 * neither a stale mark nor the clock draws it.
 */
export const treePacing = {
  refetchInterval: ({ state }: Query<KeptPage>): number | false =>
    isLive(state.data) ? false : (state.data?.every ?? false),
  enabled: ({ state }: Query<KeptPage>): boolean => !isLive(state.data),
};

// How an answer stays fresh, with no field it leaves unset.
const pacing = ({ every, live }: DrawPacing): DrawPacing => ({
  ...(every !== undefined && { every }),
  ...(live && { live }),
});

const hashedOf = (kept: KeptPage | undefined): HashedTree | undefined =>
  kept?.hash === undefined ? undefined : { root: kept.root, hash: kept.hash };

type Shown = DrawPacing & { pages: number };

// The very object kept, so nothing that draws it renders again, unless its tree, hash, pages or pacing moved.
const sameOrNew = (
  kept: KeptPage | undefined,
  tree: HashedTree,
  shown: Shown,
): KeptPage =>
  kept && unmoved(kept, tree, shown) ? kept : { ok: true, ...tree, ...shown };

const shownKeys = ['pages', 'every', 'live'] as const;

const unmoved = (kept: KeptPage, tree: HashedTree, shown: Shown): boolean =>
  kept.liveFailure === undefined &&
  kept.root === tree.root &&
  kept.hash === tree.hash &&
  shownKeys.every((key): boolean => kept[key] === shown[key]);
