import type {
  IncomingMessage,
  RequestListener,
  ServerResponse,
} from 'node:http';
import { attachmentLimitBytes, maxBlobUploadBytes } from '@repo/contracts';
import type { Database } from '@repo/db';
import type { CreateHTTPContextOptions } from '@trpc/server/adapters/standalone';
import { createHTTPHandler } from '@trpc/server/adapters/standalone';
import { createRpcContext, type RpcContext } from '../rpc/connection';
import type { RpcIdentity } from '../rpc/identity';
import { handleAsset, type AssetReader } from './asset-response';
import { streamBlob } from './blob-response';
import { answerError, httpStatus, reportHttpFailure } from './http-response';
import { provenIdentity, refuseUnknownToken } from './proven-caller';
import { bearerToken, type RequestGuard } from './request-guard';
import type { AppRouter } from './router';

export interface RequestListenerOptions {
  guard: RequestGuard;
  blobsFolder: string;
  // Where a Blob's stored type is read, to serve it as that type.
  database: Database;
  router: AppRouter;
  readAsset: AssetReader;
}

const blobUrlPattern = /^\/blobs\/([^/?]*)(\?.*)?$/;

// tRPC stops reading at the file ceiling plus room for multipart headers.
const multipartHeaderBytes = 65_536;

const maxBodySize = maxBlobUploadBytes + multipartHeaderBytes;

const maxVideoBodySize =
  attachmentLimitBytes('video/mp4') + multipartHeaderBytes;

const blobUploadPath = /^\/trpc\/blob\.upload(?:\?|$)/;

type Dispatch = {
  options: RequestListenerOptions;
  handleTRPC: RequestListener;
};

/*
 * Serves GET /blobs/:id, Plugin assets and the tRPC calls at /trpc/ (ADR 0002), to a paired Device inside its channel and to the Server Device on loopback (ADR-0045).
 * Nothing is served to a Connection that proved neither. A route that answers bytes refuses it here, since nothing behind the route would; a tRPC call goes to the router with no identity, which no procedure serves, so the refusal comes back in tRPC's own shape (#1696).
 */
export function createRequestListener(
  options: RequestListenerOptions,
): RequestListener {
  const handleTRPC = createTrpcHandler(options);

  return (request, response): void =>
    dispatchRequest({ options, handleTRPC }, request, response);
}

/*
 * A Connection inside a channel proved its Device at the handshake; one on the loopback plain-HTTP door proved nothing by arriving there, because a web page on a name that resolves to this computer arrives there too (#1696).
 * A route that answers bytes therefore asks here, since no procedure behind it would.
 */
function dispatchRequest(
  sources: Dispatch,
  request: IncomingMessage,
  response: ServerResponse,
): void {
  const bytes = bytesRoute(sources.options, request.url ?? '');

  if (!bytes) return sources.handleTRPC(request, response);
  answerBytes(sources.options, bytes, { request, response });
}

function answerBytes(
  options: RequestListenerOptions,
  route: RequestListener,
  { request, response }: { request: IncomingMessage; response: ServerResponse },
): void {
  if (requestIdentity(options, request)) return route(request, response);
  answerError(response, httpStatus.forbidden, 'Forbidden');
}

// The two routes that answer bytes rather than a procedure's result: a Plugin's asset, and a Blob by its id.
function bytesRoute(
  options: RequestListenerOptions,
  path: string,
): RequestListener | undefined {
  if (path.startsWith('/plugin-assets/'))
    return (request, response): void => handleAsset(options, request, response);
  const blob = blobUrlPattern.exec(path);

  if (!blob) return undefined;

  return (request, response): void =>
    handleBlob({ ...options, id: matchedBlobId(blob) }, request, response);
}

function createTrpcHandler(options: RequestListenerOptions): RequestListener {
  const normal = trpcWithLimit(options, maxBodySize);
  const upload = trpcWithLimit(options, maxVideoBodySize);

  return (request, response): void => {
    const { origin } = request.headers;

    // A web App or desktop app on an Origin of its own may read the answer only with this header, and only an Origin this Server serves gets it.
    if (origin !== undefined && options.guard.allowsOrigin(origin))
      response.setHeader('access-control-allow-origin', origin);
    const handler = isProvenUpload(options, request) ? upload : normal;

    handler(request, response);
  };
}

function trpcWithLimit(
  options: RequestListenerOptions,
  bodyLimit: number,
): RequestListener {
  return createHTTPHandler({
    router: options.router,
    createContext: ({ req }: CreateHTTPContextOptions): RpcContext =>
      httpContext(options, req),
    basePath: '/trpc/',
    maxBodySize: bodyLimit,
  });
}

function isProvenUpload(
  options: RequestListenerOptions,
  request: IncomingMessage,
): boolean {
  return (
    request.method === 'POST' &&
    blobUploadPath.test(request.url ?? '') &&
    request.headers['content-type']?.startsWith('multipart/form-data') ===
      true &&
    provenIdentity(request.socket, () =>
      options.guard.provesRequest(request),
    ) !== undefined
  );
}

function handleBlob(
  options: RequestListenerOptions & { id: string },
  request: IncomingMessage,
  response: ServerResponse,
): void {
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return answerError(response, httpStatus.methodNotAllowed, {
      message: 'Method not allowed',
      headers: { allow: 'GET, HEAD' },
    });
  streamBlob(options, options.id, { request, response }).catch(
    (cause: unknown): void => reportHttpFailure(response, cause),
  );
}

function matchedBlobId(match: RegExpExecArray): string {
  return match[1] ?? '';
}

/*
 * The Device this call is from: the one the handshake named, or the Server Device when the request itself proved it.
 * A call that proved neither carries no identity and reaches no procedure (ADR-0045), except that a caller who showed a token the Server does not know is told that instead, as the CLI tells the user.
 */
function httpContext(
  options: RequestListenerOptions,
  request: IncomingMessage,
): RpcContext {
  const token = bearerToken(request.headers);
  const identity = requestIdentity(options, request);

  refuseUnknownToken(identity, token);

  return { ...createRpcContext(request.socket, undefined, identity), token };
}

const requestIdentity = (
  options: RequestListenerOptions,
  request: IncomingMessage,
): RpcIdentity | undefined =>
  provenIdentity(request.socket, (): boolean =>
    options.guard.allowsRequest(request),
  );
