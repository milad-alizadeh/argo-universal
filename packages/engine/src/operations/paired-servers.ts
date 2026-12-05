import { randomUUID } from 'node:crypto';
import {
  PairedServers,
  ReadForwardedOperationIds,
  type PairedServerAnswer,
  type PairedServerEvent,
  type PairedServerReply,
  type PairedServerRequest,
} from '@repo/contracts/operations/paired-servers';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { TRPCError } from '@trpc/server';
import { LocalDesktopRequests, PendingReplies } from '../local-desktop';
import type { RpcConnection } from '../rpc';

const appGraceMs = 5_000;

// Longer than the App's own discovery, retry and forwarding together, so the App's reason arrives first.
const answerDeadlineMs = 40_000;

const msPerSecond = 1_000;

const unavailable = (reason: string): PairedServerAnswer => ({
  ok: false,
  message: `Paired Server is unavailable: ${reason}`,
});

const notConnected = unavailable(
  'the Argo App on this Server’s Device is not connected to it',
);

const tooSlow = unavailable(
  `the Argo App did not answer within ${answerDeadlineMs / msPerSecond} seconds; the Device may be busy`,
);

// A read can be asked again; a write may already have run.
const repeatable = (request: PairedServerRequest): boolean =>
  request.type === 'list' ||
  ReadForwardedOperationIds.has(request.operation.id);

const dropped = (request: PairedServerRequest): PairedServerAnswer =>
  unavailable(
    repeatable(request)
      ? 'the Argo App’s connection dropped before it answered'
      : 'the Argo App’s connection dropped before it answered, so the Operation may or may not have run',
  );

export class PairedServerRelay {
  private readonly receivers = new LocalDesktopRequests<PairedServerEvent>();
  private readonly replies = new PendingReplies<PairedServerAnswer>(
    randomUUID(),
  );

  public listen(
    connection: RpcConnection,
    signal: AbortSignal,
  ): AsyncGenerator<PairedServerEvent> {
    return this.receivers.listen(connection, signal, { type: 'ready' });
  }

  public reply(connection: RpcConnection, reply: PairedServerReply): void {
    this.replies.answer(connection, reply);
  }

  public async list(): Promise<PairedServers> {
    if (!this.receivers.latest()) return [];

    return PairedServers.parse(await this.request({ type: 'list' }));
  }

  public async request(request: PairedServerRequest): Promise<Json> {
    const lost = dropped(request);
    let answer = await this.ask(request, lost, false);

    // The App reconnects within moments after a hiccup; only a read is safe to ask twice.
    if (answer === lost && repeatable(request))
      answer = await this.ask(request, lost, true);

    if (!answer.ok)
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message: answer.message,
      });

    return answer.result;
  }

  private async ask(
    request: PairedServerRequest,
    lost: PairedServerAnswer,
    reconnecting: boolean,
  ): Promise<PairedServerAnswer> {
    const receiver = await this.receivers.wait(appGraceMs, reconnecting);

    if (!receiver) return notConnected;

    return this.replies.ask({
      connection: receiver.connection,
      signal: receiver.signal,
      disconnected: lost,
      deadline: { milliseconds: answerDeadlineMs, answer: tooSlow },
      send: (requestId) =>
        receiver.send({ type: 'request', requestId, request }),
    });
  }
}
