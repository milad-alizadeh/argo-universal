export type { Connection, ConnectionState } from './stores/connection';

export { signalAppForeground } from './stores/app-foreground';

export { holdCacheOnline } from './stores/cache-online';

export {
  useConnectionState,
  useResubscribeOnReconnect,
} from './hooks/use-connection-state';

export {
  type CallFailure,
  connectionLostMessage,
  failureMessage,
  subscriptionFailure,
} from './utils/connection-failure';

export { ConnectionContext, useConnection } from './stores/connection-context';

export { observeConnectionClose } from './stores/connection-close-events';

export { type OpenConnection, openConnection } from './api/open-connection';

export {
  isPaired,
  type PairedEndpoint,
  type ServerEndpoint,
} from './api/server-endpoint';

export { pairWithServer } from './api/pair-with-server';

export { requestServerKey } from './api/request-server-key';

export { retryServer } from './api/retry-server';

export { bonjourDeclared } from './discovery/bonjour-declared';

// The connect step passes this as `browse`; null where the platform cannot browse.
export { browseServers } from './discovery/browse-servers';

export {
  type BrowseServers,
  type KnownServer,
  resolveServer,
  type ServerAddress,
} from './discovery/resolve-server';

export {
  type BlobRead,
  BlobReadContext,
  type BlobUrl,
  BlobUrlContext,
  createServerBlobRead,
  createServerBlobUrl,
  createServerMediaUrl,
  createVideoStartUrl,
  useBlobRead,
  useBlobUrl,
  useChannelUrls,
  useVideoStartUrl,
  useVideoUrl,
  VideoStartUrlContext,
  VideoUrlContext,
} from './api/trpc/blob-url';

export {
  type ClientError,
  type ServerMutation,
  type TRPC,
  TRPCProvider,
  useTRPC,
  useTRPCClient,
} from './api/trpc/context';

export { formatServerClock, formatServerStart } from './components/server-time';

export { ConnectionBanner } from './components/connection-banner/connection-banner';
