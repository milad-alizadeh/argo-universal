import { readConversationSections, type VoiceMessage } from '../feed';
import type { VoiceSay } from './conversation-types';
import { inPieces } from './pieces';
import type { VoiceDelivery } from './provider';
import { endingDelivery, endingText, told, type Ended } from './relay-ending';
import { relayWords } from './relay-words';
import type { SessionHappening } from './session-link';

// What the Agent said during the running Turn that the voice may still need at its end.
type TurnMemory = { resultSent: boolean; last: string | null };

const freshTurn = (): TurnMemory => ({ resultSent: false, last: null });

// A question can sit inside a result or a Markdown heading. A question mark inside a URL is not one.
const questionMark = /\?(?=$|[\s*_'"”’])/u;

// The sections of an Agent message the voice may hear: all but silent analysis.
const sayable = (text: string): VoiceMessage[] =>
  readConversationSections(text).filter(({ kind }) => kind !== 'analysis');

export type Said = Extract<
  SessionHappening,
  { type: 'agent.message' | 'person.typed' }
>;

/*
 * What the voice is told of the Session's words: the Agent's results to read out, its progress as background, a Prompt
 * the person typed, and each Turn's end. Silent analysis and Tool output never reach it.
 */
export class AgentWords {
  private turn = freshTurn();
  private awaitingAnswer = false;

  public constructor(private readonly speak: (say: VoiceSay) => void) {}

  public said(happening: Said): void {
    if (happening.type === 'agent.message')
      this.agentSaid(happening.text, happening.turnless);
    else {
      this.takeQuestion();
      this.tell(relayWords.typed(happening.text), 'background');
    }
  }

  // An utterance can answer the last question once.
  public takeQuestion(): boolean {
    const asked = this.awaitingAnswer;

    this.awaitingAnswer = false;

    return asked;
  }

  public tell(
    text: string,
    delivery: VoiceDelivery,
    kind: 'tell' | 'result' | 'permission' = 'tell',
  ): void {
    for (const piece of inPieces(text))
      this.speak({ kind, text: piece, delivery });
  }

  // Said at once even while the person speaks: a failure, a Session waiting on them, or the answer to their own request.
  public tellUrgently(text: string, delivery: VoiceDelivery): void {
    for (const piece of inPieces(text))
      this.speak({ kind: 'tell', text: piece, delivery, urgent: true });
  }

  public turnEnded(ended: Ended): void {
    const { resultSent, last } = this.turn;
    this.turn = freshTurn();

    if (!resultSent && last) this.handOver(last);
    const delivery = endingDelivery(ended, told(resultSent, last));

    if (ended.error === null) this.tell(endingText(ended), delivery);
    else this.tellUrgently(endingText(ended), delivery);
  }

  // The Agent's answer, for the voice to read out.
  private handOver(text: string, followsResult = false): void {
    this.awaitingAnswer =
      questionMark.test(text) || (followsResult && this.awaitingAnswer);
    this.tell(text, 'speak', 'result');
  }

  /*
   * Analysis stays silent, so the voice is never told it. A message outside any Turn has no Turn end to speak its
   * progress at, so only its result is spoken (#2506).
   */
  private agentSaid(text: string, turnless: boolean): void {
    let followsResult = !turnless && this.turn.resultSent;

    for (const section of sayable(text)) {
      if (section.kind === 'result') {
        this.handOver(section.body, followsResult);
        followsResult = true;
      } else this.tell(section.body, 'background');

      if (!turnless) this.remember(section);
    }
  }

  private remember({ kind, body }: VoiceMessage): void {
    if (kind === 'result') this.turn = { resultSent: true, last: null };
    else if (kind === 'progress') this.turn.last = body;
  }
}
