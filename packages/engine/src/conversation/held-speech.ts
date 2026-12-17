import type { VoiceSay } from './conversation-types';
import type { ConversationProviderEvent } from './provider';

export const heldSpeechTiming = {
  /*
   * How long the person must stay quiet after their turn, or the voice after its own, before held speech is said.
   * GPT-Live ends the person's turn at a pause mid-sentence ("um") and may fill it with "Mm-hmm", so this outlasts such a pause.
   */
  quietMs: 2500,
  // How long an open turn may go with no word, from the person or the voice, before held speech is said anyway, so a lost turn end holds nothing for ever.
  stallMs: 3000,
  // Spoken news held this long is no longer news: the voice gets it as background, and the Feed keeps it.
  staleMs: 60_000,
};

// What answers the voice's own call, for a hand-over or a picture: the voice waits on it, so it is never held.
const answersVoice = (say: VoiceSay): boolean =>
  say.kind === 'reply' || say.kind === 'image';

// What waits only for the person, never for the voice: the Agent's answer to a voice request, a Permission request, and urgent news.
const isUrgent = (say: VoiceSay): boolean => {
  switch (say.kind) {
    case 'permission':
      return true;
    case 'tell':
    case 'result':
      return say.urgent === true;
    default:
      return false;
  }
};

// Spoken news that waited too long, as background the voice may use if asked; a result stops being a Read-out.
const asBackground = (say: VoiceSay): VoiceSay =>
  say.kind === 'tell' || say.kind === 'result'
    ? { kind: 'tell', text: say.text, delivery: 'background' }
    : say;

type Held = {
  say: VoiceSay;
  urgent: boolean;
  at: number;
  handedOver?: () => void;
};

/*
 * Holds what the voice would be told until the person has clearly finished their turn (ADR-0064).
 * The person holds everything but the answers to the voice's own calls; news that is not urgent also waits for the
 * voice to finish its turn, since GPT-Live can fold news into a turn already under way.
 */
export class HeldSpeech {
  private readonly held: Held[] = [];
  // Set while the person is in their turn or the quiet after it.
  private personHold: ReturnType<typeof setTimeout> | undefined;
  // Set while a voice turn is open; it ends the turn when the voice goes the stall cap without a word.
  private voiceStall: ReturnType<typeof setTimeout> | undefined;
  // Set during the quiet after a voice turn.
  private voiceQuiet: ReturnType<typeof setTimeout> | undefined;

  public constructor(private readonly speak: (say: VoiceSay) => void) {}

  public say(say: VoiceSay, handedOver?: () => void): void {
    const held: Held = { say, urgent: isUrgent(say), at: Date.now() };

    if (handedOver) held.handedOver = handedOver;

    if (answersVoice(say)) return this.deliver(held);

    this.held.push(held);
    this.release();
  }

  /*
   * The person's turn holds speech from its start, before any words are transcribed, up to the stall cap with no word,
   * then for the quiet after it. The voice's turn holds news until it ends, or goes the stall cap without a word, then for the quiet after it.
   */
  public heard(event: ConversationProviderEvent): void {
    switch (event.type) {
      case 'person.speaking':
        this.holdForPerson(
          event.speaking ? heldSpeechTiming.stallMs : heldSpeechTiming.quietMs,
        );
        break;
      case 'person.transcript':
        this.holdForPerson(
          event.final ? heldSpeechTiming.quietMs : heldSpeechTiming.stallMs,
        );
        break;
      case 'person.turn.completed':
        this.holdForPerson(heldSpeechTiming.quietMs);
        break;
      case 'voice.transcript':
        if (this.voiceStall !== undefined) this.watchVoiceStall();
        break;
      case 'speaking':
        if (event.interrupted) this.holdForPerson(heldSpeechTiming.stallMs);

        if (event.speaking) this.watchVoiceStall();
        else this.endVoiceTurn();
        break;
      default:
        break;
    }
  }

  // The Conversation ended: nothing held is said. The Agent's words are in the Feed.
  public close(): void {
    clearTimeout(this.personHold);
    clearTimeout(this.voiceStall);
    clearTimeout(this.voiceQuiet);
    this.personHold = undefined;
    this.voiceStall = undefined;
    this.voiceQuiet = undefined;
    this.held.length = 0;
  }

  private watchVoiceStall(): void {
    clearTimeout(this.voiceQuiet);
    this.voiceQuiet = undefined;
    clearTimeout(this.voiceStall);
    this.voiceStall = setTimeout(
      () => this.endVoiceTurn(),
      heldSpeechTiming.stallMs,
    );
  }

  private endVoiceTurn(): void {
    clearTimeout(this.voiceStall);
    this.voiceStall = undefined;
    clearTimeout(this.voiceQuiet);
    this.voiceQuiet = setTimeout(() => {
      this.voiceQuiet = undefined;
      this.release();
    }, heldSpeechTiming.quietMs);
    this.release();
  }

  private holdForPerson(ms: number): void {
    clearTimeout(this.personHold);
    this.personHold = setTimeout(() => {
      this.personHold = undefined;
      this.release();
    }, ms);
  }

  private mayDeliver({ urgent }: Held): boolean {
    if (this.personHold !== undefined) return false;

    return (
      urgent || (this.voiceStall === undefined && this.voiceQuiet === undefined)
    );
  }

  // Says what may be said now, in the order it came; urgent words can pass news still held for the voice. News that waited too long becomes background.
  private release(): void {
    const ready = this.held.filter((held) => this.mayDeliver(held));

    for (const held of ready) {
      this.held.splice(this.held.indexOf(held), 1);

      this.deliver(
        !held.urgent && Date.now() - held.at >= heldSpeechTiming.staleMs
          ? { ...held, say: asBackground(held.say) }
          : held,
      );
    }
  }

  private deliver({ say, handedOver }: Held): void {
    handedOver?.();
    this.speak(say);
  }
}
