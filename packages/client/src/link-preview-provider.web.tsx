import type { LinkPreviewData } from '@repo/contracts';
import type { AppRouter } from '@repo/engine/router';
import {
  LinkPreviewContext,
  type LinkPreviewSource,
} from '@repo/kit/primitives/overlays/link-preview';
import { LinkPreviewCard } from '@repo/kit/primitives/overlays/link-preview';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { TRPCClient } from '@trpc/client';
import { useMemo, type ReactNode } from 'react';
import { useBlobUrl, useTRPCClient } from '#features/connection';
import { useServerScope } from '#lib/product/server-scope';
import type { BlobUrl } from './features/connection/api/trpc/blob-url';
import { linkPreviewData } from './lib/product/link-preview-data';
import { serverKey } from './lib/product/server-key';

export function LinkPreviewProvider({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  const client = useTRPCClient();
  const cache = useQueryClient();
  const imageUrl = useBlobUrl();
  const serverId = useServerScope().id;

  const source = useMemo(
    () => previewSource({ client, cache, imageUrl, serverId }),
    [client, cache, imageUrl, serverId],
  );

  return <LinkPreviewContext value={source}>{children}</LinkPreviewContext>;
}

interface PreviewSourceInputs {
  client: TRPCClient<AppRouter>;
  cache: QueryClient;
  imageUrl: BlobUrl;
  serverId: string;
}

function previewSource({
  client,
  cache,
  imageUrl,
  serverId,
}: PreviewSourceInputs): LinkPreviewSource {
  return {
    load: async (href): Promise<ReactNode> => {
      const data = await cache.fetchQuery(queryOptions(client, serverId, href));

      return card(data, imageUrl);
    },
  };
}

function card(data: LinkPreviewData | null, imageUrl: BlobUrl): ReactNode {
  return data ? (
    <LinkPreviewCard data={linkPreviewData(data, imageUrl)} />
  ) : null;
}

type PreviewQueryOptions = {
  queryKey: readonly unknown[];
  queryFn: () => Promise<LinkPreviewData | null>;
  staleTime: number;
  retry: false;
};

function queryOptions(
  client: TRPCClient<AppRouter>,
  serverId: string,
  href: string,
): PreviewQueryOptions {
  return {
    queryKey: serverKey(serverId, 'linkPreview', href),
    queryFn: () => client.linkPreview.get.query({ href }),
    // Short, so each hover asks the Server again; the Server's cache decides how fresh each kind must be.
    staleTime: 5000,
    retry: false,
  };
}
