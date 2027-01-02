import type {
  ConversationAvailability,
  ConversationLimit,
  ConversationTrouble,
  VoiceLanguage,
  VoiceOption,
} from '@repo/contracts';
import type { ScreenImage } from '@repo/contracts/operations';

/*
 * The Conversation provider interface (ADR-0064). It names no vendor: only a provider's own module does.
 * A provider starts a Conversation from the App's offer, reports what was said and asked for, accepts text to speak or to keep as background, and ends the call. Audio travels straight between the App and the provider; the Engine only relays the offer and the answer.
 */

// The connection's standing as the provider sees it; `disconnected` is a call trying to reconnect. It stays behind the provider seam: the App reads the call's status and trouble instead.
export type ConversationConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'error';

// Why a provider closed a call; `limit` is a call closed because the person's allowance ran out.
export type ConversationClosedReason = 'ended' | 'lost' | 'error' | 'limit';

export type ConversationProviderEvent =
  | { type: 'status'; status: ConversationConnectionStatus }
  // What the person said; `final` is false while the words may still change.
  | { type: 'person.transcript'; id: string; text: string; final: boolean }
  // The provider confirmed the whole utterance. A transcript finalized early for the Feed does not count.
  | { type: 'person.turn.completed'; id: string; text: string }
  | { type: 'person.speaking'; speaking: boolean }
  // What the voice said; `final` is false while it is still speaking.
  | { type: 'voice.transcript'; id: string; text: string; final: boolean }
  | { type: 'voice.turn.completed'; id: string }
  // The person asked for work; answer it with `reply` under this id. `turnId` is the person's turn it was heard in, when the provider names one: the id their transcript comes under. `turnStartMissed` is a turn that began while the provider could not report it, so it may be older than what the voice asked last.
  | {
      type: 'work.requested';
      requestId: string;
      text: string;
      turnId?: string;
      turnStartMissed?: true;
    }
  // The voice wants a still picture of the person's screen; answer it with `reply` under this id, and with `look` when the Engine takes one.
  | { type: 'frame.requested'; requestId: string }
  // The voice started or stopped speaking.
  | { type: 'speaking'; speaking: boolean; interrupted?: true }
  // Trouble on the person's side of the call, such as a microphone the App may not use; null once it clears. Reconnecting is the Engine's to say.
  | {
      type: 'trouble';
      trouble: Exclude<ConversationTrouble, 'reconnecting'> | null;
    }
  // What the call has used so far; `limit` is the allowance left when the report says so.
  | {
      type: 'usage';
      inputTokens: number;
      outputTokens: number;
      limit?: ConversationLimit;
    }
  // How much of the provider's allowance is left, as a fraction from 0 to 1.
  | ({ type: 'limit' } & ConversationLimit)
  // Something worth keeping in the Server's log about how the call goes, such as a dropped link; never shown, never audio or tokens.
  | { type: 'trail'; note: string; closure?: true }
  // `why` is the provider's own reason in plain words, for the Notice that says why the call ended.
  | { type: 'closed'; reason: ConversationClosedReason; why?: string };

// What the voice does with text it is given: say it aloud, or keep it as background it may use later.
export type VoiceDelivery = 'speak' | 'background';

// Time-sensitive instructions such as permission questions only go over a live link, or wait for a call's first one; a lost link drops them.
export type VoiceReplay = 'rejoin' | 'live';

// What the person chose for every call: what it is told and how it hands work over. The voice is the account's (ADR-0064).
export interface ConversationSetup {
  // The person's custom instructions; told after Argo's own.
  instructions?: string;
  // Whether the voice says a short line when it hands a request over; the provider's own default when left out.
  filler?: boolean;
  // What the voice is given before the call starts, such as how to greet the person.
  opening?: string;
}

export interface ConversationStartRequest extends ConversationSetup {
  // The App's connection offer.
  offer: string;
  // What the voice is told about the Session before it speaks; it comes last.
  briefing: string;
  // The App's AudioContext rate, for a provider that plays PCM at that rate.
  sampleRate?: number;
}

export interface ConversationProviderCall {
  // The connection answer the App completes its connection with.
  readonly answer: string;
  // Listen to the call; the returned function stops listening.
  listen: (listener: (event: ConversationProviderEvent) => void) => () => void;
  // Answer a request for work.
  reply: (requestId: string, text: string, delivery: VoiceDelivery) => void;
  // Tell the voice something it did not ask for.
  tell: (text: string, delivery: VoiceDelivery, replay?: VoiceReplay) => void;
  // Gives the voice one still picture of the person's screen as background it may look at. A call that cannot take images leaves it out, and the Engine never captures for it. Never stored.
  look?: (image: ScreenImage) => void;
  // End the call; ending an ended call does nothing.
  end: () => void;
}

// The voice and the language the person's account keeps, and the voices it lists for that language (ADR-0064).
export interface AccountVoices {
  // The voice a call speaks with; null when the account lists none.
  voice: string | null;
  language: VoiceLanguage;
  voices: VoiceOption[];
}

export interface ConversationProvider {
  // What Settings lists the provider by: a stable id, its name, and whether it is still experimental.
  readonly id: string;
  readonly label: string;
  readonly experimental: boolean;
  // Whether a call can start now, and if not, why.
  availability: () => Promise<ConversationAvailability>;
  // The account's voices for the language it keeps; `locale` is the App's language, asked for while that is auto.
  voices: (locale: string) => Promise<AccountVoices>;
  // Keep a voice from `voices`, or the language spoken, on the account, for the next call.
  chooseVoice: (voice: string) => Promise<void>;
  chooseLanguage: (language: VoiceLanguage) => Promise<void>;
  start: (
    request: ConversationStartRequest,
  ) => Promise<ConversationProviderCall>;
}
