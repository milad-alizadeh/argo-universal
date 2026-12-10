import type {
  ConversationAvailability,
  VoiceLanguage,
  VoiceOption,
} from '@repo/contracts';
import type { ScreenImage } from '@repo/contracts/operations';
import type {
  ConversationClosedReason,
  VoiceDelivery,
  AccountVoices,
  ConversationProvider,
  ConversationProviderCall,
  ConversationProviderEvent,
  ConversationStartRequest,
} from './provider';

export interface FakeVoiceOptions {
  // Whether the provider is usable; the reason is what it says when it is not.
  usable?: boolean;
  reason?: string;
  // When the call reports itself connected: after a delay in milliseconds, or only when a test calls `connect()`.
  connect?: number | 'manual';
  // Makes starting a call fail with this message.
  failStart?: string;
  // The voices the fake account lists; one by default.
  voices?: VoiceOption[];
  // Makes reading the fake account's voices fail.
  failVoices?: boolean;
  // Whether its calls take images, as a provider with the capability does; off by default.
  images?: boolean;
}

// Something the Engine told the voice, as a test reads it back.
export type FakeVoiceMessage =
  | { kind: 'reply'; requestId: string; text: string; delivery: VoiceDelivery }
  | { kind: 'tell'; text: string; delivery: VoiceDelivery };

const defaultConnectDelay = 400;

/*
 * A Conversation provider that carries no audio, for Engine tests and for development (`ARGO_CONVERSATION_PROVIDER=fake`).
 * It implements the real interface; a test drives what the person says through the call it returns.
 */
// What the fake account keeps, as the person's ChatGPT account would; `locales` are the languages asked for.
type FakeAccount = {
  voice: string | null;
  language: VoiceLanguage;
  locales: string[];
};

export class FakeConversationProvider implements ConversationProvider {
  public readonly id: string = 'fake';
  public readonly label = 'Fake Conversation provider';
  public readonly experimental = true;
  public readonly calls: FakeConversation[] = [];
  public readonly account: FakeAccount = {
    voice: null,
    language: 'auto',
    locales: [],
  };
  private options: FakeVoiceOptions;

  public constructor(options: FakeVoiceOptions = {}) {
    this.options = options;
  }

  public configure(options: FakeVoiceOptions): void {
    this.options = { ...this.options, ...options };
  }

  public availability(): Promise<ConversationAvailability> {
    return Promise.resolve(
      this.options.usable === false
        ? { usable: false, reason: this.options.reason ?? 'Not available' }
        : { usable: true },
    );
  }

  public voices(locale: string): Promise<AccountVoices> {
    if (this.options.failVoices === true)
      return Promise.reject(new Error('The account cannot be read'));

    this.account.locales.push(locale);

    const voices = this.options.voices ?? [{ id: 'fake', label: 'Fake voice' }];

    const voice =
      voices.find(({ id }) => id === this.account.voice)?.id ??
      voices[0]?.id ??
      null;

    return Promise.resolve({ voice, language: this.account.language, voices });
  }

  public chooseVoice(voice: string): Promise<void> {
    this.account.voice = voice;

    return Promise.resolve();
  }

  public chooseLanguage(language: VoiceLanguage): Promise<void> {
    this.account.language = language;

    return Promise.resolve();
  }

  public start(request: ConversationStartRequest): Promise<FakeConversation> {
    if (this.options.usable === false)
      return Promise.reject(new Error(this.options.reason ?? 'Not available'));

    const { failStart } = this.options;

    if (failStart !== undefined) return Promise.reject(new Error(failStart));
    const call = new FakeConversation(request);

    if (this.options.images === true) call.takeImages();
    this.calls.push(call);
    this.scheduleConnect(call);

    return Promise.resolve(call);
  }

  private scheduleConnect(call: FakeConversation): void {
    const { connect = defaultConnectDelay } = this.options;

    if (connect !== 'manual') setTimeout(() => call.connect(), connect);
  }

  // The call most recently started.
  public get call(): FakeConversation {
    const call = this.calls.at(-1);

    if (!call) throw new Error('No Conversation was started');

    return call;
  }
}

export class FakeConversation<
  Request extends { offer: string } = ConversationStartRequest,
> implements ConversationProviderCall {
  public readonly answer: string;
  public readonly sent: FakeVoiceMessage[] = [];
  // The images the Engine gave the voice, when the provider takes them.
  public readonly images: ScreenImage[] = [];
  public look?: (image: ScreenImage) => void;

  // The call can be given images, as a provider with the capability allows.
  public takeImages(): void {
    this.look = (image: ScreenImage): void => {
      this.images.push(image);
    };
  }
  public ended = false;
  // What the provider reports as it hangs up, such as the words the voice said so far.
  public readonly wordsAtEnd: ConversationProviderEvent[] = [];
  private readonly listeners = new Set<
    (event: ConversationProviderEvent) => void
  >();

  public constructor(public readonly request: Request) {
    this.answer = `fake-answer:${request.offer}`;
  }

  public listen(
    listener: (event: ConversationProviderEvent) => void,
  ): () => void {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  }

  public reply(requestId: string, text: string, delivery: VoiceDelivery): void {
    this.sent.push({ kind: 'reply', requestId, text, delivery });
  }

  public tell(text: string, delivery: VoiceDelivery): void {
    this.sent.push({ kind: 'tell', text, delivery });
  }

  public end(): void {
    for (const event of this.wordsAtEnd.splice(0)) this.emit(event);
    this.ended = true;
  }

  // What a test makes the provider report.
  public emit(event: ConversationProviderEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  // A call that ended reports no connection, however late a scheduled connect fires.
  public connect(): void {
    if (!this.ended) this.emit({ type: 'status', status: 'connected' });
  }

  public personSays(text: string, id = 'person'): void {
    this.emit({ type: 'person.transcript', id, text, final: true });
  }

  // The person is mid-sentence: their turn is open and its words may still change.
  public personSpeaking(text: string, id = 'person'): void {
    this.emit({ type: 'person.transcript', id, text, final: false });
  }

  public voiceSays(text: string, id = 'voice'): void {
    this.emit({ type: 'voice.transcript', id, text, final: true });
  }

  // `turnId` names the person's turn the voice heard the request in, as GPT-Live's hand-over does.
  public requestWork(requestId: string, text: string, turnId?: string): void {
    this.emit(
      turnId === undefined
        ? { type: 'work.requested', requestId, text }
        : { type: 'work.requested', requestId, text, turnId },
    );
  }

  // The voice asks to look at the person's screen.
  public requestFrame(requestId: string): void {
    this.emit({ type: 'frame.requested', requestId });
  }

  // The provider closes the call; `why` is its own reason in plain words, when it gives one.
  public close(reason: ConversationClosedReason = 'ended', why?: string): void {
    this.emit(
      why === undefined
        ? { type: 'closed', reason }
        : { type: 'closed', reason, why },
    );
  }

  // Something the provider notes for the Server's log.
  public note(note: string, closure?: true): void {
    this.emit({ type: 'trail', note, ...(closure && { closure }) });
  }
}
