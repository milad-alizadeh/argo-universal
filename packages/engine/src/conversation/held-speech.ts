import type { VoiceSay } from './conversation-types';
import type { ConversationProviderEvent } from './provider';

export const heldSpeechTiming = {
  // How long the person must stay quiet after their turn before held speech is said.
  silenceMs: 1000,
  // How long an open turn may go with no word, from the person or the voice, before held speech is said anyway, so a lost turn end holds nothing for ever.
  stallMs: 3000,
};

// What is said at once, even over the person: the answer to their own request, a Permission request, a picture, and urgent news.
const isUrgent = (say: VoiceSay): boolean => {
  switch (say.kind) {
    case 'reply':
    case 'permission':
    case 'image':
      return true;
    case 'tell':
    case 'result':
      return say.urgent === true;
    default:
      return false;
  }
};

/*
 * Holds news until the voice finishes its turn and the person is quiet (ADR-0064).
 * GPT-Live can fold news into a turn already under way. Urgent words never wait.
 */
export class HeldSpeech {
  private readonly held: (() => void)[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  // Set while a voice turn is open; it ends the turn when the voice goes the stall cap without a word.
  private voiceStall: ReturnType<typeof setTimeout> | undefined;

  public constructor(private readonly speak: (say: VoiceSay) => void) {}

  public say(say: VoiceSay, handedOver?: () => void): void {
    const deliver = (): void => {
      handedOver?.();
      this.speak(say);
    };

    if (!this.isHolding() || isUrgent(say)) deliver();
    else this.held.push(deliver);
  }

  /*
   * The person's words keep speech held: an open turn up to the stall cap, a finished one for the silence after it.
   * The voice's turn keeps it held until the turn ends, or until the voice goes the stall cap without a word.
   */
  public heard(event: ConversationProviderEvent): void {
    switch (event.type) {
      case 'person.transcript':
        this.holdFor(
          event.final ? heldSpeechTiming.silenceMs : heldSpeechTiming.stallMs,
        );
        break;
      case 'person.turn.completed':
        this.holdFor(heldSpeechTiming.silenceMs);
        break;
      case 'voice.transcript':
        if (this.voiceStall !== undefined) this.watchVoiceStall();
        break;
      case 'speaking':
        if (event.interrupted) this.holdFor(heldSpeechTiming.stallMs);

        if (event.speaking) this.watchVoiceStall();
        else this.endVoiceTurn();
        break;
      default:
        break;
    }
  }

  // The Conversation ended: nothing held is said. The Agent's words are in the Feed.
  public close(): void {
    clearTimeout(this.timer);
    clearTimeout(this.voiceStall);
    this.timer = undefined;
    this.voiceStall = undefined;
    this.held.length = 0;
  }

  private watchVoiceStall(): void {
    clearTimeout(this.voiceStall);
    this.voiceStall = setTimeout(
      () => this.endVoiceTurn(),
      heldSpeechTiming.stallMs,
    );
  }

  private endVoiceTurn(): void {
    clearTimeout(this.voiceStall);
    this.voiceStall = undefined;
    this.release();
  }

  private holdFor(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.release();
    }, ms);
  }

  private isHolding(): boolean {
    return this.voiceStall !== undefined || this.timer !== undefined;
  }

  private release(): void {
    if (this.isHolding()) return;

    for (const deliver of this.held.splice(0)) deliver();
  }
}
