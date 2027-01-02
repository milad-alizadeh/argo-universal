import type { WebSocket } from 'ws';
import { fitting } from '../../pieces';
import type {
  VoiceDelivery,
  ConversationProviderCall,
  ConversationProviderEvent,
  VoiceReplay,
} from '../../provider';
import { CallListeners } from '../../provider-listeners';
import { ControlLink, type ControlLinkOptions } from './control-link';
import { LinkReader } from './link-events';
import { LinkTrail } from './link-trail';
import { longestWhy } from './service-close';

export type GptLiveCallOptions = ControlLinkOptions & {
  answer: string;
  // The control link, which may still be joining.
  link: Promise<WebSocket>;
};

type LinkContent = [{ type: 'input_text'; text: string }];

// What the call says on the control link, as Codex writes it (codex-rs realtime_websocket/protocol.rs, RealtimeOutboundMessage).
type LinkMessage =
  | {
      type: 'delegation.context.append';
      delegation_item_id: string;
      channel: string;
      content: LinkContent;
    }
  | { type: 'session.context.append'; channel: string; content: LinkContent }
  | { type: 'session.close' };

const channelOf = (delivery: VoiceDelivery): string =>
  delivery === 'speak' ? 'speakable' : 'commentary';

// The most bytes one context append carries; Codex sends longer text in pieces (methods_frameless_bidi.rs, CONTEXT_APPEND_MAX_BYTES).
const appendMaxBytes = 500;

/*
 * Text in pieces of at most `appendMaxBytes` UTF-8 bytes that join back to the whole. A piece ends after a space when
 * that keeps most of it, so a word is not cut, and never splits a character.
 */
function piecesOf(text: string): LinkContent[] {
  const pieces: string[] = [];
  let rest = text;

  while (Buffer.byteLength(rest) > appendMaxBytes) {
    const fit = fitting(rest, appendMaxBytes);
    const space = fit.lastIndexOf(' ');
    const piece = space >= fit.length / 2 ? fit.slice(0, space + 1) : fit;
    pieces.push(piece);
    rest = rest.slice(piece.length);
  }

  return [...pieces, rest].map((piece) => [
    { type: 'input_text', text: piece },
  ]);
}

// A close on the call's expiry is the call reaching its longest, whatever the service called it.
const onTime = (event: ConversationProviderEvent): ConversationProviderEvent =>
  event.type === 'closed' && event.reason === 'ended'
    ? { ...event, why: longestWhy }
    : event;

// What only a running call reports: somebody speaking, or what was said or asked for.
const runningReports = new Set<ConversationProviderEvent['type']>([
  'person.speaking',
  'person.transcript',
  'person.turn.completed',
  'speaking',
  'voice.transcript',
  'voice.turn.completed',
  'work.requested',
]);

/*
 * One GPT-Live call after the service answered, over the control link it keeps for its whole life.
 * The link also carries raw audio, which is dropped unread; audio travels between the App and the service, never through here.
 * What happens to the link goes to the call's trail, for the Server's log.
 */
export class GptLiveCall
  extends CallListeners
  implements ConversationProviderCall
{
  public readonly answer: string;
  private readonly reader = new LinkReader();
  private readonly trail = new LinkTrail(Date.now());
  private readonly link: ControlLink;
  private ended = false;
  private reportedConnected = false;
  private lastNote: string | undefined;

  public constructor(options: GptLiveCallOptions) {
    super();
    this.answer = options.answer;
    this.link = new ControlLink(
      options.link,
      {
        frame: (frame): void => this.onFrame(frame),
        audio: (): void => this.noticeRunning(),
        event: (event): void => this.emit(event),
        note: (note, closure): void => this.note(note, closure),
        ended: (): boolean => this.ended,
      },
      options,
    );
  }

  public reply(requestId: string, text: string, delivery: VoiceDelivery): void {
    // Spoken delegation replies can include a live permission question.
    const replay = delivery === 'speak' ? 'live' : 'rejoin';

    for (const content of piecesOf(text))
      this.sendOut(
        {
          type: 'delegation.context.append',
          delegation_item_id: requestId,
          channel: channelOf(delivery),
          content,
        },
        replay,
      );
  }

  public tell(
    text: string,
    delivery: VoiceDelivery,
    replay: VoiceReplay = 'rejoin',
  ): void {
    for (const content of piecesOf(text))
      this.sendOut(
        {
          type: 'session.context.append',
          channel: channelOf(delivery),
          content,
        },
        replay,
      );
  }

  // Hanging up keeps what was said so far: the turns still open are settled before the call ends.
  public end(): void {
    if (this.ended) return;

    for (const event of this.reader.closing()) this.emit(event);
    this.sendOut({ type: 'session.close' }, 'live');
    this.finish();
  }

  private emit(event: ConversationProviderEvent): void {
    if (this.ended) return;

    if (event.type === 'closed')
      for (const transcript of this.reader.closing()) this.deliver(transcript);

    if (event.type === 'status' && event.status === 'connected')
      this.reportedConnected = true;
    this.deliver(event);

    if (event.type === 'closed') this.finish();
  }

  // A note repeated back to back, as each refused join is, is kept once.
  private note(note: string, closure?: true): void {
    if (note === this.lastNote) return;
    this.lastNote = note;
    this.emit({ type: 'trail', note, ...(closure && { closure }) });
  }

  private finish(): void {
    this.ended = true;
    this.link.close();
  }

  private sendOut(message: LinkMessage, replay: VoiceReplay): void {
    this.link.send(JSON.stringify(message), replay);
  }

  private onFrame(frame: string): void {
    for (const { note, closure } of this.trail.read(frame))
      this.note(note, closure);

    const events = this.reader.read(frame);

    if (events.some(({ type }) => runningReports.has(type)))
      this.noticeRunning();

    for (const event of events) this.emit(this.timed(event));
  }

  /*
   * `session.started` may come before the link has joined, as the App connects meanwhile. Audio or a turn on the link
   * shows the session runs, so the call is connected then too.
   */
  private noticeRunning(): void {
    if (!this.reportedConnected)
      this.emit({ type: 'status', status: 'connected' });
  }

  private timed(event: ConversationProviderEvent): ConversationProviderEvent {
    return this.trail.expired(Date.now()) ? onTime(event) : event;
  }
}
