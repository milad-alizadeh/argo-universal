import type { VoiceSay } from './conversation-types';
import type { ConversationProviderEvent } from './provider';

export const heldSpeechTiming = {
  // How long the person must stay quiet after their turn before held speech is said.
  silenceMs: 1000,
  // How long an open turn may go with no word from the person before held speech is said anyway, so a lost turn end holds nothing for ever.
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
  private voiceSpeaking = false;

  public constructor(private readonly speak: (say: VoiceSay) => void) {}

  public say(say: VoiceSay, handedOver?: () => void): void {
    const deliver = (): void => {
      handedOver?.();
      this.speak(say);
    };

    if (!this.isHolding() || isUrgent(say)) deliver();
    else this.held.push(deliver);
  }

  // The person's words keep speech held: an open turn up to the stall cap, a finished one for the silence after it.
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
      case 'speaking':
        if (event.interrupted) this.holdFor(heldSpeechTiming.stallMs);
        this.voiceSpeaking = event.speaking;
        this.release();
        break;
      default:
        break;
    }
  }

  // The Conversation ended: nothing held is said. The Agent's words are in the Feed.
  public close(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.held.length = 0;
  }

  private holdFor(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.release();
    }, ms);
  }

  private isHolding(): boolean {
    return this.voiceSpeaking || this.timer !== undefined;
  }

  private release(): void {
    if (this.isHolding()) return;

    for (const deliver of this.held.splice(0)) deliver();
  }
}
