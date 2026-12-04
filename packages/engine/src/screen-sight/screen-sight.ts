import {
  maxMobileScreenImageLength,
  type AppScreenshotResult,
  type ScreenImage,
  type ScreenRequester,
  type ScreenSightReply,
  type ScreenSightStreamEvent,
} from '@repo/contracts/operations';
import {
  ConnectionRequests,
  LocalDesktopRequests,
  PendingReplies,
} from '../local-desktop';
import type { RpcConnection } from '../rpc';
import { noticeFor, type ScreenNotice } from './notices';

export type NoticeWriter = (sessionId: string, notice: ScreenNotice) => void;

const isPairedPhone = ({ identity, surface }: RpcConnection): boolean =>
  identity?.serverDevice === false &&
  (surface?.platform === 'ios' || surface?.platform === 'android');

const validMobileImage = ({ data }: ScreenImage): boolean =>
  data.length <= maxMobileScreenImageLength &&
  Buffer.from(data, 'base64').toString('base64') === data;

const mobileTimeout = {
  milliseconds: 10_000,
  answer: {
    status: 'not_available',
    reason: 'The selected App did not answer the capture request.',
  },
} as const;

export class ScreenSight {
  private readonly desktops =
    new LocalDesktopRequests<ScreenSightStreamEvent>();
  private readonly phones = new ConnectionRequests<ScreenSightStreamEvent>(
    isPairedPhone,
  );
  private readonly pending = new PendingReplies<AppScreenshotResult>('screen-');

  // `notify` writes a capture's Notice into the requesting Session's Feed.
  public constructor(private readonly notify: NoticeWriter = (): void => {}) {}

  public async capture(
    requester: ScreenRequester,
    deviceId?: string,
  ): Promise<AppScreenshotResult> {
    const result = await this.take(requester, deviceId);
    this.announce(requester, result, deviceId !== undefined);

    return result;
  }

  private take(
    requester: ScreenRequester,
    deviceId: string | undefined,
  ): Promise<AppScreenshotResult> {
    const receiver =
      deviceId === undefined
        ? this.desktops.latest()
        : this.phones.latest(
            ({ identity }) =>
              identity?.serverDevice === false &&
              identity.deviceId === deviceId,
          );

    if (!receiver) return Promise.resolve({ status: 'not_opened' });

    return this.pending.ask({
      connection: receiver.connection,
      signal: receiver.signal,
      disconnected: { status: 'not_opened' },
      deadline: deviceId === undefined ? undefined : mobileTimeout,
      send: (requestId) =>
        receiver.send({ type: 'capture', requestId, requester }),
    });
  }

  private announce(
    requester: ScreenRequester,
    result: AppScreenshotResult,
    mobile: boolean,
  ): void {
    if (requester.kind !== 'person')
      this.notify(requester.sessionId, noticeFor(requester, result, mobile));
  }

  // What an App says to a request: only the Connection that was asked may answer it.
  public answer(connection: RpcConnection, reply: ScreenSightReply): void {
    if (
      isPairedPhone(connection) &&
      reply.answer.status === 'captured' &&
      !validMobileImage(reply.answer.image)
    ) {
      this.pending.answer(connection, {
        requestId: reply.requestId,
        answer: {
          status: 'not_available',
          reason: 'The selected App returned an invalid or oversized picture.',
        },
      });

      return;
    }

    this.pending.answer(connection, reply);
  }

  public async *requests(
    connection: RpcConnection,
    signal: AbortSignal = connection.signal,
  ): AsyncGenerator<ScreenSightStreamEvent> {
    const receivers = isPairedPhone(connection) ? this.phones : this.desktops;
    yield* receivers.listen(connection, signal, { type: 'ready' });
  }
}
