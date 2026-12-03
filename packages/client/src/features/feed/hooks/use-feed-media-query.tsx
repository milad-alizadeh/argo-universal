import type { BlobRef } from '@repo/contracts';
import { skipToken, useQuery } from '@tanstack/react-query';
import type * as React from 'react';
import { createContext, use } from 'react';
import { useBlobUrl, useTRPC, useVideoUrl } from '#features/connection';
import {
  type FeedMedia,
  FeedMediaContext,
  type HostedPreview,
} from './feed-media-context';
import { useBlobRefSource, useBlobRefUri } from './use-blob-uri';

// The Session whose Checkout a named file is read from.
const MediaSessionContext = createContext('');

// A video's poster does not change, so it is asked for once.
function useVideoPoster(blob: BlobRef | undefined): BlobRef | null | undefined {
  const trpc = useTRPC();

  return useQuery({
    ...trpc.media.poster.queryOptions(
      blob ? { blobId: blob.blobId } : skipToken,
    ),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  }).data;
}

// A file the Server will not read, or could not, answers null, and the Feed draws nothing for it.
function useLocalMedia(path: string): { blob: BlobRef } | null | undefined {
  const trpc = useTRPC();
  const sessionId = use(MediaSessionContext);

  const query = useQuery({
    ...trpc.media.local.queryOptions({ sessionId, path }),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });

  return query.isError ? null : query.data;
}

function useMessageImage(
  id: string | undefined,
  href: string,
): { blob: BlobRef } | null | undefined {
  const trpc = useTRPC();
  const sessionId = use(MediaSessionContext);

  const query = useQuery({
    ...trpc.media.messageImage.queryOptions(
      id ? { sessionId, id, href } : skipToken,
    ),
    staleTime: ({ state }) => (state.data ? Number.POSITIVE_INFINITY : 0),
    retry: false,
  });

  return query.isError ? null : query.data;
}

// How long a video site's title and poster stand before the Server is asked again.
const previewStaleMs = 300_000;

function useHostedPreview(href: string | undefined): HostedPreview | undefined {
  const trpc = useTRPC();

  const query = useQuery({
    ...trpc.linkPreview.get.queryOptions(href ? { href } : skipToken),
    staleTime: previewStaleMs,
    retry: false,
  });

  if (query.isPending && query.fetchStatus !== 'idle') return undefined;
  const data = query.data;

  return data?.kind === 'web' ? { title: data.title, image: data.image } : {};
}

const useImageUri = (blob: BlobRef | undefined): string =>
  useBlobRefUri(useBlobUrl(), blob);

const useImageSource = (blob: BlobRef | undefined): string | null =>
  useBlobRefSource(useBlobUrl(), blob);

const useVideoUri = (blob: BlobRef | undefined): string =>
  useBlobRefUri(useVideoUrl(), blob);

const feedMedia: FeedMedia = {
  useVideoPoster,
  useLocalMedia,
  useMessageImage,
  useHostedPreview,
  useImageUri,
  useImageSource,
  useVideoUri,
};

// Supplies a Session's Feed with what the Server knows of the videos and images its messages name.
export function FeedMediaProvider({
  sessionId,
  children,
}: {
  sessionId: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <MediaSessionContext value={sessionId}>
      <FeedMediaContext value={feedMedia}>{children}</FeedMediaContext>
    </MediaSessionContext>
  );
}
