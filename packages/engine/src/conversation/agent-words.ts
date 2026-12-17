import { readConversationSections, type VoiceMessage } from '../feed';
import type { VoiceSay } from './conversation-types';
import { inVoicePieces } from './pieces';
import type { VoiceDelivery } from './provider';
import { endingDelivery, endingText, told, type Ended } from './relay-ending';
import { relayWords } from './relay-words';
import type { SessionHappening } from './session-link';

// What the Agent said during the running Turn that the voice may still need at its end.
type TurnMemory = {
  resultSent: boolean;
  last: { text: string; voicePrompted: boolean; turnId?: string } | null;
};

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

  public constructor(
    private readonly speak: (say: VoiceSay, handedOver?: () => void) => void,
  ) {}

  public said(happening: Said): void {
    if (happening.type === 'agent.message') this.agentSaid(happening);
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

  // `urgent` is a tell that waits only for the person, never for the voice: a failure, a Session waiting on them, or the answer to their own request.
  public tell(
    text: string,
    delivery: VoiceDelivery,
    kind: 'tell' | 'urgent' | 'permission' = 'tell',
  ): void {
    for (const piece of inVoicePieces(text))
      this.speak(
        kind === 'urgent'
          ? { kind: 'tell', text: piece, delivery, urgent: true }
          : { kind, text: piece, delivery },
      );
  }

  public turnEnded(ended: Ended): void {
    const { resultSent, last } = this.turn;
    this.turn = freshTurn();

    if (!resultSent && last)
      this.handOver(last.text, last.voicePrompted, { turnId: last.turnId });
    this.tell(
      endingText(ended),
      endingDelivery(ended, told(resultSent, last?.text ?? null)),
      ended.error === null ? 'tell' : 'urgent',
    );
  }

  // The Agent's answer, for the voice to read out.
  private handOver(
    text: string,
    voicePrompted: boolean,
    {
      turnId,
      followsResult = false,
    }: { turnId?: string; followsResult?: boolean },
  ): void {
    const pieces = inVoicePieces(text);

    const markQuestion = (): void => {
      this.awaitingAnswer =
        questionMark.test(text) || (followsResult && this.awaitingAnswer);
    };

    for (const [index, piece] of pieces.entries()) {
      const result: VoiceSay = {
        kind: 'result',
        text: piece,
        delivery: 'speak',
      };

      if (turnId) result.turnId = turnId;

      if (voicePrompted) result.urgent = true;
      this.speak(result, index === 0 ? markQuestion : undefined);
    }
  }

  /*
   * Analysis stays silent, so the voice is never told it. A message outside any Turn has no Turn end to speak its
   * progress at, so only its result is spoken (#2506).
   */
  private agentSaid({
    text,
    turnless,
    voicePrompted,
    turnId,
  }: Extract<Said, { type: 'agent.message' }>): void {
    const direct = voicePrompted === true;
    let followsResult = !turnless && this.turn.resultSent;

    for (const section of sayable(text)) {
      if (section.kind === 'result') {
        this.handOver(section.body, direct, { turnId, followsResult });
        followsResult = true;
      } else this.tell(section.body, 'background');

      if (!turnless) this.remember(section, direct, turnId);
    }
  }

  private remember(
    { kind, body }: VoiceMessage,
    voicePrompted: boolean,
    turnId?: string,
  ): void {
    if (kind === 'result') this.turn = { resultSent: true, last: null };
    else if (kind === 'progress')
      this.turn.last = { text: body, voicePrompted, turnId };
  }
}
