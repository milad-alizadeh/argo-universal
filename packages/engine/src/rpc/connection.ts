import { randomUUID } from 'node:crypto';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { PluginSurface } from '@repo/contracts/plugins/kit';
import { createRejectionCounter } from '@repo/machine-log';
import { TRPCError } from '@trpc/server';
import { identityOf, type RpcIdentity, type RpcSocket } from './identity';

const rejections = createRejectionCounter('Plugin surface header');

const appInstanceRejections = createRejectionCounter('App instance');

export type { RpcSocket } from './identity';

export interface RpcConnection {
  id: string;
  signal: AbortSignal;
  surface?: PluginSurface;
  // Who this Connection proved to be; absent when nothing admitted it, which every procedure refuses.
  identity?: RpcIdentity;
}

export interface RpcContext {
  token?: string;
  connection: RpcConnection;
}

/*
 * The Connection a call arrived on. `identity` is whatever admitted the socket, unless the caller names one: a plain-HTTP request proves the Server Device per request, not per socket (#1696).
 */
export function createRpcContext(
  socket: RpcSocket,
  params?: Record<string, string | undefined> | null,
  identity: RpcIdentity | undefined = identityOf(socket),
): RpcContext {
  const signal = abortOnClose(socket);
  const appInstance = parseAppInstance(params?.['appInstance']);

  if (identity) connectionIdentities.set(signal, identity);

  if (identity && appInstance)
    appConnections.set(signal, JSON.stringify([identity, appInstance]));

  return { connection: socketConnection(params, signal, identity) };
}

const appInstancePattern = /^[0-9a-f]{32}$/;

function parseAppInstance(value: string | undefined): string | undefined {
  if (value === undefined || appInstancePattern.test(value)) return value;
  appInstanceRejections.report(
    'Invalid App instance',
    'Expected 32 hexadecimal digits',
  );

  return undefined;
}

const appConnections = new WeakMap<AbortSignal, string>();

const connectionIdentities = new WeakMap<AbortSignal, RpcIdentity>();

export const identityOfConnection = (
  signal: AbortSignal,
): RpcIdentity | undefined => connectionIdentities.get(signal);

const closeReports = new WeakMap<AbortSignal, Promise<string>>();

export function reportConnectionClose(
  signal: AbortSignal,
  report: Promise<string>,
): void {
  closeReports.set(signal, report);
}

export const connectionCloseReport = (
  signal: AbortSignal,
): Promise<string> | undefined => closeReports.get(signal);

// The running App instance, scoped to the Device the socket proved.
export const appOfConnection = (signal: AbortSignal): string | undefined =>
  appConnections.get(signal);

const aborters = new WeakMap<RpcSocket, AbortController>();

/*
 * One controller and one `close` listener per socket, however many requests it carries: a keep-alive socket, and the paired Device's one channel for its whole run, would otherwise add a listener for every request.
 */
function abortOnClose(socket: RpcSocket): AbortSignal {
  const known = aborters.get(socket);

  if (known) return known.signal;
  const controller = new AbortController();
  socket.once('close', () => controller.abort());
  aborters.set(socket, controller);

  return controller.signal;
}

/*
 * What a call needs of its Connection once it is in hand: that the socket it arrived on has not closed since. A stream started on a socket that is already gone would otherwise run with nothing to say when to stop.
 */
export function liveConnection(
  connection: RpcConnection,
  message: string,
): RpcConnection {
  if (connection.signal.aborted)
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message,
    });

  return connection;
}

function socketConnection(
  params: Record<string, string | undefined> | null | undefined,
  signal: AbortSignal,
  identity: RpcIdentity | undefined,
): RpcConnection {
  return {
    id: randomUUID(),
    signal,
    surface: reportedSurface(params?.['pluginSurface']),
    identity,
  };
}

// A missing surface reports no wire version, and that App sees "Update Argo", not a broken Connection. A surface that is present but not JSON or not recognised does too, and is reported.
const reportedSurface = (
  reported: string | undefined,
): PluginSurface | undefined => (reported ? readSurface(reported) : undefined);

function readSurface(text: string): PluginSurface | undefined {
  const json = parseJson(text);

  return json === undefined ? undefined : recognisedSurface(json);
}

function parseJson(text: string): Json | undefined {
  try {
    return JSON.parse(text);
  } catch (cause) {
    rejections.report('non-JSON surface', cause);

    return undefined;
  }
}

function recognisedSurface(json: Json): PluginSurface | undefined {
  const parsed = PluginSurface.safeParse(json);

  if (parsed.success) return parsed.data;
  rejections.report('unrecognised surface', parsed.error.issues);

  return undefined;
}
