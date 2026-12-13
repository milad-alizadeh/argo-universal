import type { WireNode } from '@repo/contracts/plugins/wire';
import { pluginPageFallback } from '@repo/contracts/plugins/wire-limits';
import { useQuery } from '@tanstack/react-query';
import { useScreenFocused } from '#lib/product/navigation/navigation';
import type { OnPageCall } from '../../../lib/product/plugin-registry';
import {
  type LoadingTreeRead,
  useKeepLoadingTree,
  useLoadingTree,
} from '../stores/loading-trees';
import type { PageOpening } from '../utils/page-addresses';
import { isLive } from '../utils/page-answer';
import { pageCallsPorts } from '../utils/page-calls-ports';
import { useLivePage } from './use-live-page';
import { usePageAddresses } from './use-page-addresses';
import { useOperationRunner, useTreeCalls } from './use-tree-calls';

export type PluginPageState = {
  root: WireNode | null;
  // What the page draws under its Skeleton until `root` arrives: its first rows as this Device last drew them.
  loadingTree: LoadingTreeRead;
  onPageCall: OnPageCall;
  // Why the page's latest draw failed, or null; `root` is then the last tree drawn, or the fallback.
  error: string | null;
};

/*
 * One Loader page on the connected Server (ADR-0050): its Plugin tree is kept by its Page address, so a
 * revisit draws the kept tree at once and asks again behind it, naming what it keeps so an unchanged page
 * costs no tree. A Page state change keeps the tree on screen until the next address has drawn; load more
 * appends the next page's rows; a bound search or selection changes the Page state once the edits pause.
 * Only a focused screen asks again: on a stale mark, on the page's interval, or, for a live page, on its
 * subscription.
 */
export function usePluginPage(opening: PageOpening): PluginPageState {
  const addresses = usePageAddresses();
  const { data: pageState } = useQuery(addresses.state(opening));

  const { data, isError, error } = useQuery({
    ...addresses.tree(opening, pageState),
    subscribed: useScreenFocused(),
  });

  useLivePage(addresses, opening, isLive(data));

  const root = data?.root ?? (isError ? pluginPageFallback : null);

  useKeepLoadingTree(opening, root);

  return {
    root,
    loadingTree: useLoadingTree(opening),
    onPageCall: usePluginPageCalls(opening),
    error: isError ? error.message : null,
  };
}

export function usePluginPageCalls(opening: PageOpening): OnPageCall {
  return useTreeCalls(
    pageCallsPorts(usePageAddresses(), opening, useOperationRunner()),
  );
}
