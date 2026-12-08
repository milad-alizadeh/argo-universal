import {
  maxMobileScreenImageLength,
  type AppScreenshotResult,
  type ScreenImage,
  type ScreenRequester,
  type ScreenShareEnd,
  type ScreenShareState,
  type ScreenSightReply,
  type ScreenSightStreamEvent,
} from '@repo/contracts/operations';
import {
  ConnectionRequests,
  isLocalDesktop,
  LocalDesktopRequests,
  PendingReplies,
  type Receiver as RequestReceiver,
} from '../local-desktop';
import type { RpcConnection } from '../rpc';
import {
  noticeFor,
  shareStoppedNotice,
  type CaptureTarget,
  type ScreenNotice,
} from './notices';

type Receiver = RequestReceiver<ScreenSightStreamEvent>;

export type NoticeWriter = (sessionId: string, notice: ScreenNotice) => void;

const isPhone = ({ surface }: RpcConnection): boolean =>
  surface?.platform === 'ios' || surface?.platform === 'android';

// A Paired Device's App: a phone, or a desktop App on another computer, which is only asked while it shares its screen.
const isPairedDevice = (connection: RpcConnection): boolean =>
  connection.identity?.serverDevice === false &&
  (isPhone(connection) || connection.surface?.platform === 'desktop');

const validMobileImage = ({ data }: ScreenImage): boolean =>
  data.length <= maxMobileScreenImageLength &&
  Buffer.from(data, 'base64').toString('base64') === data;

const notSharing = {
  status: 'not_available',
  reason:
    'The selected Device is not sharing its screen. Ask the person to share it from the Composer’s plus menu.',
} as const;

// Why a share stopped without the person stopping it, in words both the person and the Agent read.
const endWords = ({ cause, detail }: ScreenShareEnd): string => {
  if (cause === 'idle') return 'no picture was asked for in 5 minutes';

  if (cause === 'conversation') return 'the Conversation it started in ended';

  return detail ? `the system ended it (${detail})` : 'the system ended it';
};

const lostConnection =
  'the Device sharing it lost its Connection to the Server';

// What the Agent hears instead of a silent picture of the desktop, once, after its Session's share stopped by itself.
const shareGone = (why: string): AppScreenshotResult => ({
  status: 'not_available',
  reason: `The person’s screen share stopped by itself: ${why}. No picture was taken. Ask the person to share their screen again from the Composer’s plus menu.`,
});

// The Server Device's desktop App takes the whole display; the answer says so, so the Agent never mistakes it for a share.
const fromDesktop = (result: AppScreenshotResult): AppScreenshotResult =>
  result.status === 'captured' && result.source === undefined
    ? { ...result, source: 'desktop' }
    : result;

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
  private readonly paired = new ConnectionRequests<ScreenSightStreamEvent>(
    isPairedDevice,
  );
  // The Session each sharing App Connection shares its screen with; gone when the share stops or the Connection closes.
  private readonly shares = new Map<RpcConnection, string>();
  // Why each Session's share stopped by itself, until its Agent next asks for a picture or a new share starts.
  private readonly stopped = new Map<string, string>();
  private readonly pending = new PendingReplies<AppScreenshotResult>('screen-');

  // `notify` writes a capture's Notice into the requesting Session's Feed.
  public constructor(private readonly notify: NoticeWriter = (): void => {}) {}

  public async capture(
    requester: ScreenRequester,
    deviceId?: string,
  ): Promise<AppScreenshotResult> {
    const { target, result } = await this.take(requester, deviceId);
    this.announce(requester, result, target);

    return result;
  }

  private async take(
    requester: ScreenRequester,
    deviceId: string | undefined,
  ): Promise<{ target: CaptureTarget; result: AppScreenshotResult }> {
    const shared =
      deviceId === undefined ? this.shareFor(requester) : undefined;

    if (shared)
      return { target: 'share', result: await this.ask(shared, requester) };

    if (deviceId === undefined) {
      const why = this.stoppedFor(requester);

      if (why !== undefined)
        return { target: 'stopped', result: shareGone(why) };

      const desktop = this.desktops.latest();

      return {
        target: 'desktop',
        result: fromDesktop(await this.ask(desktop, requester)),
      };
    }

    return {
      target: 'device',
      result: await this.askDevice(deviceId, requester),
    };
  }

  /*
   * A phone answers with its Argo window when it shares nothing with the requester's Session; a Paired Mac is asked only
   * while it shares its screen with that Session.
   */
  private askDevice(
    deviceId: string,
    requester: ScreenRequester,
  ): Promise<AppScreenshotResult> {
    const receiver = this.paired.latest(
      ({ identity }) =>
        identity?.serverDevice === false && identity.deviceId === deviceId,
    );

    if (
      receiver &&
      !isPhone(receiver.connection) &&
      !this.sharesWith(receiver, requester)
    )
      return Promise.resolve(notSharing);

    return this.ask(receiver, requester);
  }

  private sharing({ connection }: Receiver): boolean {
    return this.shares.has(connection);
  }

  private sharesWith(
    { connection }: Receiver,
    requester: ScreenRequester,
  ): boolean {
    return (
      requester.kind !== 'person' &&
      this.shares.get(connection) === requester.sessionId
    );
  }

  // Why the requester's Session's share stopped by itself, told once.
  private stoppedFor(requester: ScreenRequester): string | undefined {
    if (requester.kind === 'person') return undefined;

    const why = this.stopped.get(requester.sessionId);
    this.stopped.delete(requester.sessionId);

    return why;
  }

  // An App sharing its screen with the requester's Session, on any Device.
  private shareFor(requester: ScreenRequester): Receiver | undefined {
    return [...this.desktops.live(), ...this.paired.live()].findLast(
      (receiver) => this.sharesWith(receiver, requester),
    );
  }

  // Only the Server Device's own desktop App, capturing without a share, may take longer than a phone's deadline.
  private ask(
    receiver: Receiver | undefined,
    requester: ScreenRequester,
  ): Promise<AppScreenshotResult> {
    if (!receiver) return Promise.resolve({ status: 'not_opened' });

    const local =
      isLocalDesktop(receiver.connection) && !this.sharing(receiver);

    return this.pending.ask({
      connection: receiver.connection,
      signal: receiver.signal,
      disconnected: { status: 'not_opened' },
      deadline: local ? undefined : mobileTimeout,
      send: (requestId) =>
        receiver.send({ type: 'capture', requestId, requester }),
    });
  }

  private announce(
    requester: ScreenRequester,
    result: AppScreenshotResult,
    target: CaptureTarget,
  ): void {
    if (requester.kind !== 'person')
      this.notify(requester.sessionId, noticeFor(requester, result, target));
  }

  // An App starts or stops sharing its screen with a Session. Only an App that can be asked for a picture may share.
  public share(
    connection: RpcConnection,
    { sessionId, ended }: ScreenShareState,
  ): void {
    if (sessionId === null || connection.signal.aborted) {
      const was = this.shares.get(connection);
      this.shares.delete(connection);

      if (was !== undefined && ended && ended.cause !== 'person')
        this.stoppedByItself(was, endWords(ended));

      return;
    }

    if (!isPairedDevice(connection) && !isLocalDesktop(connection)) return;

    if (!this.shares.has(connection))
      connection.signal.addEventListener(
        'abort',
        () => this.connectionClosed(connection),
        { once: true },
      );
    this.shares.set(connection, sessionId);
    this.stopped.delete(sessionId);
  }

  // The Feed tells the person at once; the Agent hears it the next time it asks for a picture.
  private stoppedByItself(sessionId: string, why: string): void {
    this.stopped.set(sessionId, why);
    this.notify(sessionId, shareStoppedNotice(why));
  }

  // A reconnecting App tells its share again, which clears this; only the Agent hears it meanwhile.
  private connectionClosed(connection: RpcConnection): void {
    const was = this.shares.get(connection);
    this.shares.delete(connection);

    if (was !== undefined) this.stopped.set(was, lostConnection);
  }

  // What an App says to a request: only the Connection that was asked may answer it.
  public answer(connection: RpcConnection, reply: ScreenSightReply): void {
    if (
      (isPairedDevice(connection) || this.shares.has(connection)) &&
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
    const receivers = isPairedDevice(connection) ? this.paired : this.desktops;
    yield* receivers.listen(connection, signal, { type: 'ready' });
  }
}
