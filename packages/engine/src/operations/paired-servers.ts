import { randomUUID } from 'node:crypto';
import {
  PairedServers,
  type PairedServerAnswer,
  type PairedServerEvent,
  type PairedServerReply,
  type PairedServerRequest,
} from '@repo/contracts/operations/paired-servers';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { TRPCError } from '@trpc/server';
import { LocalDesktopRequests, PendingReplies } from '../local-desktop';
import type { RpcConnection } from '../rpc';

const unavailable = {
  ok: false,
  message: 'Paired Server is unavailable',
} as const;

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
    const receiver = this.receivers.latest();

    const answer = receiver
      ? await this.replies.ask({
          connection: receiver.connection,
          signal: receiver.signal,
          disconnected: unavailable,
          deadline: { milliseconds: 30_000, answer: unavailable },
          send: (requestId) =>
            receiver.send({ type: 'request', requestId, request }),
        })
      : unavailable;

    if (!answer.ok)
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message: answer.message,
      });

    return answer.result;
  }
}
