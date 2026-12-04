import type { LinkPreviewData } from '@repo/contracts';
import { Link } from '@repo/kit/primitives/content/link';
import { useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore, type ReactElement } from 'react';
import { z } from 'zod';
import { AppProviders } from './app-providers';
import { openOverMockSocket } from './app-providers.mocks';
import { useTRPC } from './features/connection';
import { FeedMediaProvider } from './features/feed';
import { FeedVideo } from './features/feed/components/feed-media/feed-video';
import { mockWebSocketRequests } from './websocket-report.mocks';

export const videoHref = 'https://youtu.be/testing1234';

export const guideHref = 'https://example.com/guide';

export const videoTitle = 'A guide to testing';

const video: LinkPreviewData = {
  kind: 'web',
  title: videoTitle,
  domain: 'youtu.be',
};

const PreviewRequest = z.object({
  id: z.number(),
  method: z.literal('query'),
  params: z.object({
    path: z.literal('linkPreview.get'),
    input: z.object({ href: z.string() }),
  }),
});

type PreviewReply = 'video' | 'null' | 'error';

let reads = 0;

export const linkPreviewReads = (): number => reads;

type WirePreviewReply =
  | { result: { type: 'data'; data: LinkPreviewData | null } }
  | {
      error: {
        message: string;
        code: number;
        data: { code: string; httpStatus: number };
      };
    };

function answer(kind: PreviewReply): WirePreviewReply {
  if (kind === 'error')
    return {
      error: {
        message: 'The preview could not be loaded',
        code: -32603,
        data: { code: 'INTERNAL_SERVER_ERROR', httpStatus: 500 },
      },
    };

  return { result: { type: 'data', data: kind === 'video' ? video : null } };
}

export function mockLinkPreviewRequests(kind: PreviewReply): () => void {
  reads = 0;
  const href = kind === 'video' ? videoHref : guideHref;

  return mockWebSocketRequests((_url, frame, reply) => {
    const parsed: unknown = JSON.parse(frame);

    for (const message of Array.isArray(parsed) ? parsed : [parsed]) {
      const request = PreviewRequest.safeParse(message).data;

      if (!request || request.params.input.href !== href) continue;

      reads += 1;
      reply(JSON.stringify({ id: request.id, ...answer(kind) }));
    }
  });
}

export function LinkPreviewProvidersMock({
  withVideo = false,
}: {
  withVideo?: boolean;
}): ReactElement {
  return (
    <AppProviders
      serverUrl="ws://127.0.0.1:7337"
      openServer={openOverMockSocket}
    >
      {withVideo ? (
        <FeedMediaProvider sessionId="video-session">
          <FeedVideo
            source={{
              kind: 'hosted',
              provider: 'youtube',
              href: videoHref,
              embedUrl: 'https://www.youtube-nocookie.com/embed/testing1234',
            }}
          />
          <Link href={videoHref} label="the video" />
        </FeedMediaProvider>
      ) : (
        <>
          <Link href={guideHref} label="the guide" />
          <GuideReplyMock />
        </>
      )}
    </AppProviders>
  );
}

// Observe the real hover query without starting a second read.
function GuideReplyMock(): ReactElement {
  const cache = useQueryClient();
  const trpc = useTRPC();
  const key = trpc.linkPreview.get.queryKey({ href: guideHref });

  const outcome = useSyncExternalStore(
    (changed) => cache.getQueryCache().subscribe(changed),
    () => {
      const state = cache.getQueryState(key);

      if (state?.status === 'success' && state.data === null) return 'empty';

      if (state?.status === 'error') return 'error';

      return 'waiting';
    },
  );

  return <span>Guide reply: {outcome}</span>;
}
