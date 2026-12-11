import { pcmDeltaType, pcmSpeechStartedType } from '@repo/contracts';
import type {
  ConversationProviderCall,
  ConversationProviderEvent,
  VoiceDelivery,
  VoiceReplay,
} from '../../provider';
import { CallListeners } from '../../provider-listeners';
import { relayWords } from '../../relay-words';
import { eventsOf, readGrokText, type GrokFrame } from './grok-events';
import { answerYourself, staysWithVoice } from './grok-greeting';
import { backgroundTag, lineTag } from './grok-instructions';
import { pcmReadyMessage } from './grok-pcm';
import type { GrokPeer } from './grok-peer';
import {
  grokLimitMs,
  grokLimitWhy,
  grokLostWhy,
  grokUnreadNote,
} from './grok-reasons';
import type { GrokSessionUpdate } from './grok-session';
import type { GrokSocket } from './grok-socket';

// These replies only record where the work landed. The voice does not speak them.
const quietStatus = new Set<string>([
  relayWords.started,
  relayWords.steered,
  relayWords.queued,
]);

const staySilent =
  'Stay silent. When a line to say arrives, say that line in your own voice and add nothing.';

const lineToSay = (text: string): string => `${lineTag} ${text}`;

const backgroundNote = (text: string): string => `${backgroundTag} ${text}`;

export type GrokSchedule = (ms: number, fire: () => void) => () => void;

type GrokOutbound =
  | GrokSessionUpdate
  | {
      type: 'conversation.item.create';
      item:
        | { type: 'function_call_output'; call_id: string; output: string }
        | {
            type: 'message';
            role: 'user';
            content: [{ type: 'input_text'; text: string }];
          };
    }
  | { type: 'response.create' };

const timeoutSchedule: GrokSchedule = (ms, fire) => {
  const timer = setTimeout(fire, ms);

  return () => clearTimeout(timer);
};

export type GrokCallOptions = {
  answer: string;
  peer: GrokPeer;
  limitMs?: number;
  schedule?: GrokSchedule;
};

// One Grok voice call. The credential is not kept here. Local hangup does not emit closed.
export class GrokCall
  extends CallListeners
  implements ConversationProviderCall
{
  public readonly answer: string;
  private readonly peer: GrokPeer;
  private readonly limitMs: number;
  private readonly schedule: GrokSchedule;
  private readonly waiting: string[] = [];
  private readonly pending = new Set<string>();
  private readonly speakQueue: string[] = [];
  private readonly voiceText = new Map<string, string>();
  private socket: GrokSocket | undefined;
  private cancelLimit: (() => void) | undefined;
  private ended = false;
  private ready = false;
  private connected = false;
  private responding = false;
  private responseRequested = false;
  private dropping = false;
  private speak = false;
  // The person's turn still open, so a tool call is tied to it rather than to the function item.
  private personTurn: string | undefined;

  public constructor(options: GrokCallOptions) {
    super();
    this.answer = options.answer;
    this.peer = options.peer;
    this.limitMs = options.limitMs ?? grokLimitMs;
    this.schedule = options.schedule ?? timeoutSchedule;
    this.peer.listen((message) => this.personAudio(message));
  }

  public reply(requestId: string, text: string, delivery: VoiceDelivery): void {
    const spoken = quietStatus.has(text) ? 'background' : delivery;

    this.send({
      type: 'conversation.item.create',
      item: {
        type: 'function_call_output',
        call_id: requestId,
        output: quietStatus.has(text) ? staySilent : text,
      },
    });

    if (!this.pending.delete(requestId)) return;

    if (spoken === 'speak') this.speak = true;

    if (this.pending.size > 0) return;

    if (this.speak) {
      this.speak = false;
      this.requestResponse();

      return;
    }

    this.flushSpeakQueue();
  }

  public tell(
    text: string,
    delivery: VoiceDelivery,
    _replay: VoiceReplay = 'rejoin',
  ): void {
    if (delivery !== 'speak') {
      this.sendMessage(backgroundNote(text));

      return;
    }

    // A line waits while Grok answers, while a tool call is unanswered, or while a requested response has not started.
    if (this.busy()) {
      this.speakQueue.push(text);

      return;
    }

    this.speakLine(text);
  }

  public end(): void {
    this.finish();
  }

  // The socket is open. The session update goes out, and the 120 minute cap starts.
  public opened(update: GrokSessionUpdate): void {
    if (this.ended) return;

    this.send(update);
    this.cancelLimit = this.schedule(this.limitMs, () => this.cap());
  }

  public use(socket: GrokSocket): void {
    this.socket = socket;
  }

  public text(message: string): void {
    if (this.ended) return;

    const read = readGrokText(message);

    if (read.kind === 'unreadable') {
      this.emit({ type: 'trail', note: grokUnreadNote });

      return;
    }

    if (read.kind === 'frame') {
      this.frame(read.frame);
      this.forward(message, read.frame.type);
    }
  }

  public binary(_packet: Buffer): void {
    // json transport delivers PCM as text frames. A binary frame is not played.
  }

  public lost(): void {
    if (this.ended) return;

    this.emit({ type: 'closed', reason: 'lost', why: grokLostWhy });
  }

  private frame(message: GrokFrame): void {
    this.noteControl(message);

    for (const event of eventsOf(message)) this.take(event);
  }

  private noteControl(message: GrokFrame): void {
    if (message.type === 'session.updated') this.markReady();

    if (message.type === 'input_audio_buffer.speech_started') this.interrupt();

    this.noteResponse(message);
  }

  private noteResponse(message: GrokFrame): void {
    if (message.type === 'response.created') {
      this.responding = true;
      this.responseRequested = false;
      this.dropping = false;
    }

    if (message.type === 'response.done') {
      this.responding = false;
      this.responseRequested = false;
      this.dropping = false;
      this.flushSpeakQueue();
    }
  }

  private take(event: ConversationProviderEvent): void {
    if (this.repeatConnected(event)) return;

    this.route(event);
  }

  // session.updated is mapped to connected on every frame. The call reports it once.
  private repeatConnected(event: ConversationProviderEvent): boolean {
    if (event.type !== 'status' || event.status !== 'connected') return false;

    if (this.connected) return true;

    this.connected = true;

    return false;
  }

  private route(event: ConversationProviderEvent): void {
    if (
      event.type === 'person.transcript' ||
      event.type === 'person.turn.completed'
    )
      this.personTurn = event.id;

    if (event.type === 'work.requested') {
      this.pending.add(event.requestId);

      // The model still calls ask_agent for hello. Answer here so it never becomes Agent work.
      if (staysWithVoice(event.text)) {
        this.reply(event.requestId, answerYourself, 'speak');

        return;
      }

      const { personTurn } = this;

      this.emit(
        personTurn === undefined ? event : { ...event, turnId: personTurn },
      );

      return;
    }

    this.emit(this.voiceOf(event));
  }

  // Deltas grow one partial. A done transcript replaces it.
  private voiceOf(event: ConversationProviderEvent): ConversationProviderEvent {
    if (event.type !== 'voice.transcript') return event;

    if (event.final) {
      const text = event.text || this.voiceText.get(event.id) || '';
      this.voiceText.delete(event.id);

      return { ...event, text };
    }

    const text = (this.voiceText.get(event.id) ?? '') + event.text;
    this.voiceText.set(event.id, text);

    return { ...event, text };
  }

  private markReady(): void {
    const first = !this.ready;

    this.ready = true;

    for (const packet of this.waiting.splice(0)) this.socket?.send(packet);

    if (first) this.peer.send(pcmReadyMessage);
  }

  // PCM the App plays, and the interruption the guide uses to clear that playback.
  private forward(message: string, type: string): void {
    if (type === pcmSpeechStartedType) this.peer.send(message);

    if (type === pcmDeltaType && this.ready && !this.dropping)
      this.peer.send(message);
  }

  /*
   * Speech during an open response drops audio not yet played, until that response ends.
   * Queued Agent lines stay: they are not played yet, and the person still needs them.
   * A requested response may be cancelled by this speech and never start, so it no longer holds the queue.
   */
  private interrupt(): void {
    this.waiting.length = 0;
    this.responseRequested = false;
    this.peer.dropUnplayed();

    if (this.responding) this.dropping = true;
  }

  private busy(): boolean {
    return this.responding || this.responseRequested || this.pending.size > 0;
  }

  private sendMessage(text: string): void {
    this.send({
      type: 'conversation.item.create',
      item: {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text }],
      },
    });
  }

  private speakLine(text: string): void {
    this.sendMessage(lineToSay(text));
    // force_message is a separate text-to-speech voice. The session voice says the line.
    this.requestResponse();
  }

  private requestResponse(): void {
    this.responseRequested = true;
    this.send({ type: 'response.create' });
  }

  // One queued line per free moment, so each line gets its own response.
  private flushSpeakQueue(): void {
    if (this.busy()) return;

    const next = this.speakQueue.shift();

    if (next !== undefined) this.speakLine(next);
  }

  private personAudio(message: string): void {
    if (this.ended) return;

    if (!this.ready || !this.socket) {
      this.waiting.push(message);

      return;
    }

    this.socket.send(message);
  }

  private cap(): void {
    if (this.ended) return;

    this.emit({ type: 'closed', reason: 'ended', why: grokLimitWhy });
  }

  private emit(event: ConversationProviderEvent): void {
    if (this.ended) return;

    this.deliver(event);

    if (event.type === 'closed') this.finish();
  }

  private send(message: GrokOutbound): void {
    if (this.ended) return;

    this.socket?.send(JSON.stringify(message));
  }

  private finish(): void {
    if (this.ended) return;

    this.ended = true;
    this.cancelLimit?.();
    this.cancelLimit = undefined;
    this.waiting.length = 0;
    this.socket?.close();
    this.peer.close();
  }
}
