import type { LinkPreviewData } from '@repo/contracts';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTRPC } from '#features/connection';

const changing = { staleTime: 10_000, gcTime: 60_000 };

const stable = { staleTime: 300_000, gcTime: 600_000 };

const missing = { staleTime: 30_000, gcTime: 30_000 };

// Keep both the hover card and Feed poster on the Server's tRPC key, with refresh following the kind of answer.
function timing(data: LinkPreviewData | null | undefined): typeof stable {
  if (!data) return missing;

  return data.kind === 'issue' || data.kind === 'pullRequest'
    ? changing
    : stable;
}

interface LinkPreviewQuery {
  data: LinkPreviewData | null | undefined;
  loading: boolean;
}

export function useLinkPreviewQuery(
  href: string | undefined,
): LinkPreviewQuery {
  const trpc = useTRPC();
  const cache = useQueryClient();

  const options = trpc.linkPreview.get.queryOptions(
    href ? { href } : skipToken,
  );

  const query = useQuery({
    ...options,
    staleTime: ({ state }) =>
      state.data === undefined ? 0 : timing(state.data).staleTime,
    gcTime: timing(cache.getQueryData(options.queryKey)).gcTime,
    retry: false,
  });

  return {
    data: query.data,
    loading: query.isPending && query.fetchStatus !== 'idle',
  };
}
