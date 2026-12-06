import { MediaUrlContext } from '@repo/kit/primitives/content/media-url';
import type * as React from 'react';
import { type ReactNode, useMemo } from 'react';
import type { BlobRead, OpenConnection } from '#features/connection';
import {
  BlobReadContext,
  BlobUrlContext,
  createServerBlobRead,
  createServerBlobUrl,
  createServerMediaUrl,
  useChannelUrls,
  useServerVideoStartUrl,
  VideoStartUrlContext,
  VideoUrlContext,
} from '#features/connection';
import type { AppServer } from '#features/servers';
import { LinkPreviewProvider } from './link-preview-provider';

export interface ServerUrlsProps {
  server: AppServer;
  // Present for a paired Server, whose Blobs and assets are read inside its channel.
  read: OpenConnection['fetch'];
  children: ReactNode;
}

// Images and Plugin media: over HTTP from the loopback routes of the Server on this Device, and out of the channel for a paired Server.
export function ServerUrls({
  server,
  read,
  children,
}: ServerUrlsProps): React.JSX.Element {
  const channel = useChannelUrls(read, server.id);
  const loopback = useLoopbackUrls(server.url);

  const loopbackStart = useServerVideoStartUrl(
    loopback?.read ?? noRead,
    server.id,
  );

  if (channel && read)
    return (
      <UrlProviders {...channel} read={read}>
        {children}
      </UrlProviders>
    );

  if (!loopback) throw new Error('A Server with no URL needs a channel');

  return (
    <UrlProviders {...loopback} videoStartUrl={loopbackStart}>
      {children}
    </UrlProviders>
  );
}

const noRead: BlobRead = () =>
  Promise.reject(new Error('A Server with no URL has nothing to read'));

function useLoopbackUrls(
  serverUrl: string | undefined,
): Omit<LoopbackUrls, 'videoStartUrl'> | undefined {
  return useMemo(() => {
    if (serverUrl === undefined) return;

    const blobUrl = createServerBlobUrl(serverUrl);

    return {
      blobUrl,
      // The loopback route serves ranges, so the player reads and seeks the Blob itself.
      videoUrl: blobUrl,
      mediaUrl: createServerMediaUrl(serverUrl),
      read: createServerBlobRead(serverUrl),
    };
  }, [serverUrl]);
}

function UrlProviders({
  blobUrl,
  videoUrl,
  videoStartUrl,
  mediaUrl,
  read,
  children,
}: ServerUrlFns & {
  read: BlobRead;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <BlobUrlContext.Provider value={blobUrl}>
      <VideoUrlContext.Provider value={videoUrl}>
        <VideoStartUrlContext.Provider value={videoStartUrl}>
          <BlobReadContext.Provider value={read}>
            <MediaUrlContext.Provider value={mediaUrl}>
              <LinkPreviewProvider>{children}</LinkPreviewProvider>
            </MediaUrlContext.Provider>
          </BlobReadContext.Provider>
        </VideoStartUrlContext.Provider>
      </VideoUrlContext.Provider>
    </BlobUrlContext.Provider>
  );
}

interface ServerUrlFns {
  blobUrl: ReturnType<typeof createServerBlobUrl>;
  videoUrl: ReturnType<typeof createServerBlobUrl>;
  videoStartUrl: ReturnType<typeof createServerBlobUrl>;
  mediaUrl: ReturnType<typeof createServerMediaUrl>;
}

interface LoopbackUrls extends ServerUrlFns {
  read: BlobRead;
}
