import { WebSocket } from 'ws';
import type { ConversationProviderEvent, VoiceReplay } from '../../provider';
import { CallGone, LinkFailed } from './gpt-live-requests';
import { keepAlive } from './link-keepalive';
import { goneWhy, lostWhy, unjoinedWhy } from './service-close';

// Opens the call's control link again; rejects when the service will not have it.
type RejoinLink = () => Promise<WebSocket>;

export type ControlLinkOptions = {
  rejoin: RejoinLink;
  // How long a lost link may stay down before the call closes as lost.
  lostLinkMs: number;
  // How often the link is checked with a ping.
  pingMs: number;
  missedPong?: () => void;
};

// What the link tells the call it belongs to: each text frame, that audio came, what it does to the call, and notes for the log.
export interface LinkHost {
  frame: (frame: string) => void;
  // An audio frame, dropped unread.
  audio: () => void;
  event: (event: ConversationProviderEvent) => void;
  note: (note: string, closure?: true) => void;
  ended: () => boolean;
}

const retryMs = 100;

const closeNote = (code: number, reason: Buffer): string => {
  const said = reason.toString('utf8');

  return said === '' ? `link closed ${code}` : `link closed ${code} ${said}`;
};

const messageOf = (error: Error | string): string =>
  typeof error === 'string' ? error : error.message;

// Why the first link never joined, for the person; a cause already in plain words, such as being signed out, stands.
function firstJoinWhy(error: Error | string): string {
  if (error instanceof CallGone) return goneWhy;

  return error instanceof LinkFailed ? unjoinedWhy : messageOf(error);
}

/*
 * The call's control link, kept for its whole life. The call is answered while its first link still joins: what is said
 * until then waits for it, and a refusal fails the call.
 * A lost link is joined again until it has been down for `lostLinkMs`, then the call closes as lost; a join already
 * under way settles first, as the service may answer that it no longer has the call, which ends the call at once. A link
 * that stops answering pings is dropped and counts as lost.
 */
export class ControlLink {
  // Only frames that could not be sent are kept, for this provider call's next link.
  private readonly unsentFrames: string[] = [];
  // Undefined until the first link joins.
  private link: WebSocket | undefined;
  private lostTimer: ReturnType<typeof setTimeout> | undefined;
  // A join is under way; the link has been down past `lostLinkMs`.
  private joining = false;
  private overdue = false;
  private stopKeepalive: () => void = () => {};

  public constructor(
    first: Promise<WebSocket>,
    private readonly host: LinkHost,
    private readonly options: ControlLinkOptions,
  ) {
    void first.then(
      (link) => this.joined(link),
      (error: Error | string) => this.neverJoined(error),
    );
  }

  private neverJoined(error: Error | string): void {
    this.host.note(`first join refused: ${messageOf(error)}`);
    this.host.event({
      type: 'closed',
      reason: 'error',
      why: firstJoinWhy(error),
    });
  }

  // Words only a live link may carry still wait for the first one: no link was lost, so they are not late.
  public send(text: string, replay: VoiceReplay): void {
    if (this.link?.readyState === WebSocket.OPEN) this.link.send(text);
    else if (!this.link || replay === 'rejoin') this.unsentFrames.push(text);
  }

  // Anything already sent leaves before the closing frame does. A first link still joining closes once it has.
  public close(): void {
    if (!this.link) return;
    clearTimeout(this.lostTimer);
    this.unsentFrames.length = 0;
    this.stopKeepalive();
    this.link.close();
  }

  // A call that ended meanwhile still says so, or the service would keep it.
  private joined(link: WebSocket): void {
    this.attach(link);
    this.sendUnsent();

    if (this.host.ended()) this.close();
  }

  private sendUnsent(): void {
    for (const text of this.unsentFrames.splice(0)) this.send(text, 'rejoin');
  }

  private attach(link: WebSocket): void {
    this.link = link;
    link.on('message', (data, isBinary) => {
      if (!this.holds(link)) return;

      if (isBinary) this.host.audio();
      else if (Buffer.isBuffer(data)) this.host.frame(data.toString('utf8'));
    });
    link.on('close', (code, reason) =>
      this.onClose(link, closeNote(code, reason)),
    );
    link.on('error', () => {});
    this.stopKeepalive();
    this.stopKeepalive = keepAlive(link, this.options.pingMs, () =>
      this.silent(link),
    );
    link.resume();
  }

  private silent(link: WebSocket): void {
    this.options.missedPong?.();

    this.host.note(
      `link answered no ping in ${this.options.pingMs} ms; dropped it`,
    );
    link.terminate();
  }

  // Only the link the call holds counts: one replaced or closed with the call says nothing.
  private holds(link: WebSocket): boolean {
    return this.link === link && !this.host.ended();
  }

  private onClose(link: WebSocket, note: string): void {
    if (!this.holds(link)) return;
    this.host.note(note, true);
    this.host.event({ type: 'status', status: 'disconnected' });
    this.lostTimer ??= setTimeout(() => this.late(), this.options.lostLinkMs);
    this.rejoin();
  }

  private late(): void {
    this.overdue = true;

    if (!this.joining)
      this.host.event({ type: 'closed', reason: 'lost', why: lostWhy });
  }

  private rejoin(): void {
    setTimeout(() => {
      if (!this.host.ended()) void this.joinAgain();
    }, retryMs);
  }

  private async joinAgain(): Promise<void> {
    this.joining = true;
    await this.options.rejoin().then(
      (link) => this.rejoined(link),
      (error: Error | string) => this.refused(error),
    );
    this.joining = false;
  }

  // The service no longer having the call ends it now; any other refusal tries again until the link is overdue.
  private refused(error: Error | string): void {
    this.host.note(`rejoin refused: ${messageOf(error)}`);

    if (error instanceof CallGone)
      return this.host.event({ type: 'closed', reason: 'ended', why: goneWhy });

    if (this.overdue)
      return this.host.event({ type: 'closed', reason: 'lost', why: lostWhy });
    this.rejoin();
  }

  private rejoined(link: WebSocket): void {
    if (this.host.ended()) {
      link.resume();

      return link.close();
    }

    clearTimeout(this.lostTimer);
    this.lostTimer = undefined;
    this.overdue = false;
    this.attach(link);
    this.sendUnsent();
    this.host.event({ type: 'status', status: 'connected' });
  }
}
