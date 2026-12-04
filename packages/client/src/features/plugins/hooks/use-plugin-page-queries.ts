import type { PageState } from '@repo/contracts/plugins/page-address';
import type { WireNode } from '@repo/contracts/plugins/wire';
import { drawsNothing } from '@repo/contracts/plugins/wire-empty-page';
import { pluginPageFallback } from '@repo/contracts/plugins/wire-limits';
import {
  useQueries,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';
import { useScreenFocused } from '#lib/product/navigation/navigation';
import type { KeptPage, PageOpening } from '../utils/page-addresses';
import { isLive } from '../utils/page-answer';
import { useLivePage } from './use-live-page';
import { usePageAddresses } from './use-page-addresses';

const rootOf = ({ root }: KeptPage): WireNode => root;

const noState: PageState = {};

interface PageAvailability {
  content: 'pending' | 'empty' | 'filled';
  live: boolean;
}

function availability({
  data,
  isError,
}: UseQueryResult<KeptPage>): PageAvailability {
  const live = isLive(data);

  if (!data) return { content: isError ? 'filled' : 'pending', live };

  return { content: drawsNothing(data.root) ? 'empty' : 'filled', live };
}

const availabilityOf = (
  results: readonly UseQueryResult<KeptPage>[],
): PageAvailability[] => results.map(availability);

const statesOf = (results: readonly UseQueryResult<PageState>[]): PageState[] =>
  results.map(({ data }) => data ?? noState);

function usePluginPageStates(
  openings: readonly PageOpening[],
  subscribed: boolean,
): readonly PageState[] {
  const addresses = usePageAddresses();

  return useQueries({
    queries: openings.map((opening) => addresses.state(opening)),
    combine: statesOf,
    subscribed,
  });
}

// Observe which Pages have content, keeping the combined result while only the trees change.
export function usePluginPageAvailability(
  openings: readonly PageOpening[],
): readonly PageAvailability[] {
  const addresses = usePageAddresses();
  const subscribed = useScreenFocused();
  const states = usePluginPageStates(openings, subscribed);

  return useQueries({
    queries: openings.map((opening, at) =>
      addresses.tree(opening, states[at] ?? noState),
    ),
    combine: availabilityOf,
    subscribed,
  });
}

interface PageSelection<Selection> {
  opening: PageOpening;
  select: (page: { root: WireNode | null }) => Selection;
}

// Each observer keeps its selected rows while the other Pages change.
export function usePluginPageSelections<Selection>(
  pages: readonly PageSelection<Selection>[],
): readonly Selection[] {
  const addresses = usePageAddresses();
  const subscribed = useScreenFocused();

  const states = usePluginPageStates(
    pages.map(({ opening }) => opening),
    subscribed,
  );

  const combine = useCallback(
    (results: readonly UseQueryResult<Selection>[]) =>
      pages.map(({ select }, at) => {
        const result = results[at];

        return (
          result?.data ??
          select({ root: rootOnError(result?.isError ?? false) })
        );
      }),
    [pages],
  );

  return useQueries<
    { queryFnData: KeptPage; data: Selection; error: Error }[],
    Selection[]
  >({
    queries: pages.map(({ opening, select }, at) => ({
      ...addresses.tree(opening, states[at] ?? noState),
      select,
      enabled: false,
    })),
    combine,
    subscribed,
  });
}

const rootOnError = (isError: boolean): WireNode | null =>
  isError ? pluginPageFallback : null;

// The visible wide card reads only its own root. The Workbench owns the live follow.
export function usePluginPageRoot(opening: PageOpening): WireNode | null {
  const addresses = usePageAddresses();
  const { data: pageState } = useQuery(addresses.state(opening));

  const { data, isError } = useQuery({
    ...addresses.tree(opening, pageState),
    select: rootOf,
    enabled: false,
    subscribed: useScreenFocused(),
  });

  return data ?? rootOnError(isError);
}

// Only mounted for a Page whose last draw reports a live Loader.
export function PluginPageFollow({ opening }: { opening: PageOpening }): null {
  useLivePage(usePageAddresses(), opening, true);

  return null;
}
