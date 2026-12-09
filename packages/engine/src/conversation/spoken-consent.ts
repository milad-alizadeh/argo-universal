import type { PersonTurns } from './person-turns';
import { relayWords } from './relay-words';
import type {
  ConversationSessions,
  SpokenApplyOutcome,
  SpokenPermissionAnswer,
} from './session-link';
import { readSpokenAnswer, type SpokenAnswer } from './spoken-answer';
import type { StartedAsk, StartedAsks } from './started-asks';
import type { WaitingPermission } from './waiting-permission';

// How long a hand-over waits for the final words of the person's turn it names; they arrive 41 to 434 ms after it (voice-mode.md §14).
const finalWordsWaitMs = 1000;

type Applied = Exclude<SpokenAnswer, 'always'>;

const optionKind: Record<Applied, SpokenPermissionAnswer> = {
  allow: 'allow_once',
  reject: 'reject_once',
};

const appliedWords: Record<Applied, (title: string) => string> = {
  allow: relayWords.allowedOnce,
  reject: relayWords.rejected,
};

const unappliedWords: Record<
  Exclude<SpokenApplyOutcome, 'answered' | 'settled'>,
  (title: string) => string
> = {
  'not-offered': relayWords.answerNotOffered,
  'needs-screen': relayWords.answerOnScreen,
};

// The one request a Spoken answer may settle.
type SpokenTarget = {
  sessionId: string;
  requestId: string;
  title: string;
  kind: 'permission' | 'elicitation';
};

const settledWords = (asked: SpokenTarget): string =>
  asked.kind === 'elicitation'
    ? relayWords.questionSettled(asked.title)
    : relayWords.alreadySettled(asked.title);

const outcomeWords = (
  outcome: SpokenApplyOutcome,
  answer: Applied,
  asked: SpokenTarget,
): string => {
  if (outcome === 'answered') return appliedWords[answer](asked.title);

  if (outcome === 'settled') return settledWords(asked);

  return unappliedWords[outcome](asked.title);
};

type ConsentCall = {
  sessions: ConversationSessions;
  sessionId: string;
  permission: WaitingPermission;
  started: StartedAsks;
  turns: Pick<PersonTurns, 'announced' | 'finalSince'>;
};

/*
 * What the person says to control the work rather than ask for it: "stop", and a Spoken answer.
 * The voice hands over the person's own words, never a reply form (ADR-0064, amended after the #2406 spike), so Argo
 * reads them. A hand-over answers the announced request only when its words are an answer, it names a turn of the
 * person's heard after the announcement, that turn's final words are an answer too, and the request still waits. Then
 * Argo applies it as a click would, and the voice is told what was applied; otherwise nothing is. The Conversation's
 * own Permission request is that target whenever the voice has asked about it. Otherwise the target is the one open
 * request of a Session the Conversation's Session started.
 */
export class SpokenConsent {
  private ended = false;

  public constructor(private readonly call: ConsentCall) {}

  // The call ended: a spoken answer still waiting for the person's final words applies nothing.
  public close(): void {
    this.ended = true;
  }

  // The voice announced a request: only what the person says from now on can answer it.
  public announced(): void {
    this.call.turns.announced();
  }

  // What the voice is told of a Spoken answer, or null for other speech.
  public answer(
    text: string,
    turnId: string | undefined,
  ): Promise<string> | null {
    const asked = this.target();
    const said = readSpokenAnswer(text);

    if (!asked || !said) return null;

    return this.answered(asked, said, turnId).catch((error: Error) =>
      relayWords.unsent(error.message),
    );
  }

  private target(): SpokenTarget | null {
    return this.ownTarget() ?? this.startedTarget(this.call.started.announced);
  }

  private ownTarget(): SpokenTarget | null {
    const asked = this.call.permission.announced;

    if (!asked) return null;

    return {
      sessionId: this.call.sessionId,
      requestId: asked.requestId,
      title: asked.about.title,
      kind: 'permission',
    };
  }

  private startedTarget(asked: StartedAsk | null): SpokenTarget | null {
    if (!asked) return null;

    return {
      sessionId: asked.sessionId,
      requestId: asked.requestId,
      title: asked.what,
      kind: asked.request,
    };
  }

  private async answered(
    asked: SpokenTarget,
    said: SpokenAnswer,
    turnId: string | undefined,
  ): Promise<string> {
    const refused = this.refusal(asked, said);

    if (refused !== null) return refused;
    const heard = await this.personsAnswer(turnId);

    return this.answerable(asked)
      ? this.applyHeard(asked, heard)
      : settledWords(asked);
  }

  // What the voice is told without hearing the person out: always-allow is a click, and a settled request takes no answer.
  private refusal(asked: SpokenTarget, said: SpokenAnswer): string | null {
    if (said === 'always') return relayWords.alwaysAllowOnScreen(asked.title);

    return this.waits(asked) ? null : settledWords(asked);
  }

  // The answer in the final words of the person's turn, heard since the announcement; null without one.
  private async personsAnswer(
    turnId: string | undefined,
  ): Promise<SpokenAnswer | null> {
    if (turnId === undefined) return null;
    const words = await this.call.turns.finalSince(turnId, finalWordsWaitMs);

    return words === null ? null : readSpokenAnswer(words);
  }

  private applyHeard(
    asked: SpokenTarget,
    heard: SpokenAnswer | null,
  ): Promise<string> | string {
    if (heard === null) return relayWords.answerNotHeard(asked.title);

    return heard === 'always'
      ? relayWords.alwaysAllowOnScreen(asked.title)
      : this.apply(asked, heard);
  }

  private async apply(asked: SpokenTarget, heard: Applied): Promise<string> {
    const outcome = await this.outcome(asked, heard);

    return outcomeWords(outcome, heard, asked);
  }

  private outcome(
    asked: SpokenTarget,
    heard: Applied,
  ): Promise<SpokenApplyOutcome> {
    const { sessions } = this.call;

    return asked.kind === 'elicitation'
      ? sessions.answerElicitation(asked.sessionId, asked.requestId, heard)
      : sessions.answer(asked.sessionId, asked.requestId, optionKind[heard]);
  }

  // The request still waits, and the call that heard the answer is still up.
  private answerable(asked: SpokenTarget): boolean {
    return this.waits(asked) && !this.ended;
  }

  private waits(asked: SpokenTarget): boolean {
    return this.owns(asked)
      ? this.call.permission.isWaiting(asked.requestId)
      : this.call.started.isWaiting(asked.sessionId, asked.requestId);
  }

  private owns(asked: SpokenTarget): boolean {
    return (
      asked.kind === 'permission' && asked.sessionId === this.call.sessionId
    );
  }
}
