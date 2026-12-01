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
  return read ? (
    <ChannelServerUrls read={read} serverId={server.id}>
      {children}
    </ChannelServerUrls>
  ) : (
    <LoopbackServerUrls serverUrl={server.url}>{children}</LoopbackServerUrls>
  );
}

function ChannelServerUrls({
  read,
  serverId,
  children,
}: {
  read: typeof fetch;
  serverId: string;
  children: ReactNode;
}): React.JSX.Element {
  const { blobUrl, videoUrl, mediaUrl } = useChannelUrls(read, serverId);

  return (
    <UrlProviders
      blobUrl={blobUrl}
      videoUrl={videoUrl}
      mediaUrl={mediaUrl}
      read={read}
    >
      {children}
    </UrlProviders>
  );
}

function useLoopbackUrls(serverUrl: string | undefined): LoopbackUrls {
  if (serverUrl === undefined)
    throw new Error('A Server with no URL needs a channel');

  return useMemo(
    () => ({
      blobUrl: createServerBlobUrl(serverUrl),
      // The loopback route serves ranges, so the player reads and seeks the Blob itself.
      videoUrl: createServerBlobUrl(serverUrl),
      mediaUrl: createServerMediaUrl(serverUrl),
      read: createServerBlobRead(serverUrl),
    }),
    [serverUrl],
  );
}

function LoopbackServerUrls({
  serverUrl,
  children,
}: {
  serverUrl: string | undefined;
  children: ReactNode;
}): React.JSX.Element {
  const { blobUrl, videoUrl, mediaUrl, read } = useLoopbackUrls(serverUrl);

  return (
    <UrlProviders
      blobUrl={blobUrl}
      videoUrl={videoUrl}
      mediaUrl={mediaUrl}
      read={read}
    >
      {children}
    </UrlProviders>
  );
}

function UrlProviders({
  blobUrl,
  videoUrl,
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
        <BlobReadContext.Provider value={read}>
          <MediaUrlContext.Provider value={mediaUrl}>
            <LinkPreviewProvider>{children}</LinkPreviewProvider>
          </MediaUrlContext.Provider>
        </BlobReadContext.Provider>
      </VideoUrlContext.Provider>
    </BlobUrlContext.Provider>
  );
}

interface ServerUrlFns {
  blobUrl: ReturnType<typeof createServerBlobUrl>;
  videoUrl: ReturnType<typeof createServerBlobUrl>;
  mediaUrl: ReturnType<typeof createServerMediaUrl>;
}

interface LoopbackUrls extends ServerUrlFns {
  read: BlobRead;
}
