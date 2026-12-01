import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  PluginAssetRef,
  pluginAssetMediaTypes,
} from '@repo/contracts/plugins/assets';
import type { OpenedAsset, PluginRuntime } from '../plugins';
import { answerError, httpStatus, reportHttpFailure } from './http-response';
import { transferRanged } from './ranged-transfer';
import type { RequestGuard } from './request-guard';

export type AssetReader = PluginRuntime['openAsset'];

type AssetServices = {
  readAsset: AssetReader;
  guard: Pick<RequestGuard, 'allowsOrigin'>;
};

type AssetHeaders = {
  'content-type': string;
  'cache-control': string;
  etag: string;
  'x-content-type-options': string;
  'content-security-policy': string;
  vary: string;
};

const assetRoute = /^\/plugin-assets\/([^/]+)\/([^.]+)\.([^/?]+)$/;

const readMethods = new Set(['GET', 'HEAD']);

// Whoever is asking was settled by the listener, which admits no request this route would have to turn away itself (#1696).
export function handleAsset(
  options: AssetServices,
  request: IncomingMessage,
  response: ServerResponse,
): void {
  if (!isReadMethod(request.method)) return methodNotAllowed(response);

  allowOrigin(options.guard, request.headers.origin, response);
  serveAsset(options.readAsset, request, response).catch(
    (cause: unknown): void => reportHttpFailure(response, cause),
  );
}

const isReadMethod = (method = ''): boolean => readMethods.has(method);

function methodNotAllowed(response: ServerResponse): void {
  answerError(response, httpStatus.methodNotAllowed, {
    message: 'Method not allowed',
    headers: { allow: 'GET, HEAD' },
  });
}

/*
 * Only an Origin this Server serves may read a Plugin's asset cross-origin, exactly as on the tRPC path.
 * A recognised token says which Device is asking; it is not a reason to answer a page on an Origin this Server never serves, which is how a request that proves by token and carries a foreign Origin used to get the bytes reflected back to it.
 */
function allowOrigin(
  guard: Pick<RequestGuard, 'allowsOrigin'>,
  origin: string | undefined,
  response: ServerResponse,
): void {
  if (origin !== undefined && guard.allowsOrigin(origin))
    response.setHeader('access-control-allow-origin', origin);
}

function assetReference(path: string): PluginAssetRef | null {
  const match = assetRoute.exec(path);

  if (!match) return null;

  const parsed = PluginAssetRef.safeParse({
    pluginId: match[1],
    hash: match[2],
    format: match[3],
  });

  return parsed.success ? parsed.data : null;
}

async function openRequestedAsset(
  read: AssetReader,
  path = '',
): Promise<OpenedAsset | null> {
  const reference = assetReference(path);

  if (!reference) return null;

  return read(reference);
}

async function serveAsset(
  read: AssetReader,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const opened = await openRequestedAsset(read, request.url);

  if (!opened) return answerError(response, httpStatus.notFound, 'Not found');

  try {
    await respond(opened, request, response);
  } finally {
    await opened.file.close();
  }
}

function cacheHeaders({ reference }: OpenedAsset): AssetHeaders {
  return {
    'content-type': pluginAssetMediaTypes[reference.format],
    'cache-control': 'private, max-age=31536000, immutable',
    etag: `"${reference.hash}"`,
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; sandbox",
    vary: 'Origin',
  };
}

function isNotModified(header = '', etag: string): boolean {
  return header
    .split(',')
    .some(
      (value) =>
        value.trim().replace(/^W\//, '') === etag || value.trim() === '*',
    );
}

async function respond(
  opened: OpenedAsset,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const headers = cacheHeaders(opened);
  setCacheHeaders(response, headers);

  if (answerNotModified(opened, request, response)) return;

  await transferRanged(
    { file: opened.file, bytes: opened.bytes, etag: headers.etag },
    request,
    response,
  );
}

function answerNotModified(
  opened: OpenedAsset,
  request: IncomingMessage,
  response: ServerResponse,
): boolean {
  const etag = `"${opened.reference.hash}"`;

  if (!isNotModified(request.headers['if-none-match'], etag)) return false;

  response.writeHead(httpStatus.notModified);
  response.end();

  return true;
}

function setCacheHeaders(
  response: ServerResponse,
  headers: Record<string, string>,
): void {
  response.setHeader('accept-ranges', 'bytes');

  for (const [name, value] of Object.entries(headers))
    response.setHeader(name, value);
}
