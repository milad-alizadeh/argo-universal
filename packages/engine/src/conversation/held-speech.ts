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
      return say.urgent === true;
    default:
      return false;
  }
};

/*
 * Holds what the voice is told while the person is speaking (#2811). GPT-Live takes turns itself and speaks what it is
 * given at once, so news sent mid-sentence is said over the person. From the person's first words until their turn ends
 * and a short silence follows, news waits; it is then said in the order it came. Urgent words never wait.
 */
export class HeldSpeech {
  private readonly held: VoiceSay[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  public constructor(private readonly speak: (say: VoiceSay) => void) {}

  public say(say: VoiceSay): void {
    if (this.timer === undefined || isUrgent(say)) this.speak(say);
    else this.held.push(say);
  }

  // The person's words keep speech held: an open turn up to the stall cap, a finished one for the silence after it.
  public heard(event: ConversationProviderEvent): void {
    if (event.type === 'person.transcript')
      this.holdFor(
        event.final ? heldSpeechTiming.silenceMs : heldSpeechTiming.stallMs,
      );
    else if (event.type === 'person.turn.completed')
      this.holdFor(heldSpeechTiming.silenceMs);
  }

  // The Conversation ended: nothing held is said. The Agent's words are in the Feed.
  public close(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.held.length = 0;
  }

  private holdFor(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.release(), ms);
  }

  private release(): void {
    this.timer = undefined;

    for (const say of this.held.splice(0)) this.speak(say);
  }
}
