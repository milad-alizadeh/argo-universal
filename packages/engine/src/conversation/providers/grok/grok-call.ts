import type {
  ConversationProviderCall,
  ConversationProviderEvent,
  VoiceDelivery,
  VoiceReplay,
} from '../../provider';
import { eventsOf, readGrokText, type GrokFrame } from './grok-events';
import type { GrokPeer } from './grok-peer';
import {
  grokLimitMs,
  grokLimitWhy,
  grokLostWhy,
  grokUnreadNote,
} from './grok-reasons';
import type { GrokSessionUpdate } from './grok-session';
import type { GrokSocket } from './grok-socket';

export type GrokSchedule = (ms: number, fire: () => void) => () => void;

type GrokOutbound =
  | GrokSessionUpdate
  | {
      type: 'conversation.item.create';
      item:
        | { type: 'function_call_output'; call_id: string; output: string }
        | {
            type: 'force_message';
            role: 'assistant';
            interruptible: true;
            content: [{ type: 'output_text'; text: string }];
          }
        | {
            type: 'message';
            role: 'system';
            content: [{ type: 'input_text'; text: string }];
          };
    }
  | { type: 'response.create' };

export const timeoutSchedule: GrokSchedule = (ms, fire) => {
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
export class GrokCall implements ConversationProviderCall {
  public readonly answer: string;
  private readonly listeners = new Set<
    (event: ConversationProviderEvent) => void
  >();
  private readonly backlog: ConversationProviderEvent[] = [];
  private readonly peer: GrokPeer;
  private readonly limitMs: number;
  private readonly schedule: GrokSchedule;
  private readonly waiting: Buffer[] = [];
  private readonly pending = new Set<string>();
  private readonly voiceText = new Map<string, string>();
  private socket: GrokSocket | undefined;
  private cancelLimit: (() => void) | undefined;
  private ended = false;
  private ready = false;
  private responding = false;
  private dropping = false;
  private speak = false;

  public constructor(options: GrokCallOptions) {
    this.answer = options.answer;
    this.peer = options.peer;
    this.limitMs = options.limitMs ?? grokLimitMs;
    this.schedule = options.schedule ?? timeoutSchedule;
    this.peer.listen((packet) => this.personAudio(packet));
  }

  public listen(
    listener: (event: ConversationProviderEvent) => void,
  ): () => void {
    this.listeners.add(listener);

    for (const event of this.backlog.splice(0)) listener(event);

    return () => this.listeners.delete(listener);
  }

  public reply(requestId: string, text: string, delivery: VoiceDelivery): void {
    this.send({
      type: 'conversation.item.create',
      item: { type: 'function_call_output', call_id: requestId, output: text },
    });

    if (!this.pending.delete(requestId)) return;

    if (delivery === 'speak') this.speak = true;

    if (this.pending.size === 0 && this.speak) {
      this.speak = false;
      this.send({ type: 'response.create' });
    }
  }

  public tell(
    text: string,
    delivery: VoiceDelivery,
    _replay: VoiceReplay = 'rejoin',
  ): void {
    this.send({
      type: 'conversation.item.create',
      item:
        delivery === 'speak'
          ? {
              type: 'force_message',
              role: 'assistant',
              interruptible: true,
              content: [{ type: 'output_text', text }],
            }
          : {
              type: 'message',
              role: 'system',
              content: [{ type: 'input_text', text }],
            },
    });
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

    if (read.kind === 'frame') this.frame(read.frame);
  }

  public binary(packet: Buffer): void {
    if (this.ended || this.dropping) return;

    this.peer.send(packet);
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

    if (message.type === 'response.created') {
      this.responding = true;
      this.dropping = false;
    }

    if (message.type === 'response.done') {
      this.responding = false;
      this.dropping = false;
    }
  }

  private take(event: ConversationProviderEvent): void {
    if (event.type === 'work.requested') this.pending.add(event.requestId);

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
    this.ready = true;

    for (const packet of this.waiting.splice(0)) this.socket?.send(packet);
  }

  // Speech during an open response drops audio not yet played, until that response ends.
  private interrupt(): void {
    this.waiting.length = 0;
    this.peer.dropUnplayed();

    if (this.responding) this.dropping = true;
  }

  private personAudio(packet: Buffer): void {
    if (this.ended) return;

    if (!this.ready || !this.socket) {
      this.waiting.push(packet);

      return;
    }

    this.socket.send(packet);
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

  private deliver(event: ConversationProviderEvent): void {
    if (this.listeners.size === 0) this.backlog.push(event);

    for (const listener of this.listeners) listener(event);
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
