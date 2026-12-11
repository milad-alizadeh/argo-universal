import { relayWords } from './relay-words';
import { mentionsAnswer } from './spoken-answer';
import { mentionsChoice } from './spoken-choice';

// One Input request of a Session the Conversation's Session started.
export type StartedAsk = {
  sessionId: string;
  requestId: string;
  title: string;
  request: 'permission' | 'elicitation';
  what: string;
  accepts: boolean;
  // The option titles a spoken pick may choose; empty unless the request is a question with options.
  choices: string[];
};

export type AskSpeech = { text: string; opens: boolean };

// How long a settled request can still be named, matching the Conversation's own Permission request.
const settledGraceMs = 5000;

const same = (ask: StartedAsk, sessionId: string, requestId: string): boolean =>
  ask.sessionId === sessionId && ask.requestId === requestId;

/*
 * The Started Session requests a Spoken answer may settle, one at a time (ADR-0064). The open request is the only one
 * a yes or no applies to. Others wait, and become the open request only after it settles and the voice asks again.
 */
export class StartedAsks {
  private open: StartedAsk | null = null;
  private last: StartedAsk | null = null;
  private settledAt: number | null = null;
  private readonly waiting: StartedAsk[] = [];

  public constructor(private readonly now: () => number = Date.now) {}

  // The request a Spoken answer names: the open one, or the last one for a moment after it settles.
  public get announced(): StartedAsk | null {
    if (this.open) return this.open;

    return this.namesSettled() ? this.last : null;
  }

  public isWaiting(sessionId: string, requestId: string): boolean {
    return this.open !== null && same(this.open, sessionId, requestId);
  }

  // The Conversation's own Permission request is the spoken target, so this one waits to be asked again.
  public suspend(): void {
    if (!this.open) return;
    this.waiting.unshift(this.open);
    this.open = null;
    this.last = null;
    this.settledAt = null;
  }

  // `blocked` means the Conversation's own Permission request is the open one.
  public arrive(ask: StartedAsk, blocked: boolean): AskSpeech | null {
    if (this.known(ask)) return null;

    if (blocked || this.open) return this.queue(ask);

    return this.claim(ask);
  }

  public settled(sessionId: string, requestId: string): AskSpeech | null {
    this.drop(sessionId, requestId);

    if (!this.open || !same(this.open, sessionId, requestId)) return null;
    this.remember(this.open);

    return this.promote();
  }

  // Asks the next waiting request once nothing else is the spoken target.
  public promote(): AskSpeech | null {
    if (this.open) return null;
    const next = this.waiting.shift();

    return next ? this.claim(next) : null;
  }

  // The answer to a request for work, led by the open request only when the person's words held an answer or named an option.
  public covering(answer: string, said: string): string {
    const { open } = this;

    return open && (mentionsAnswer(said) || mentionsChoice(said, open.choices))
      ? `${relayWords.startedStillWaiting(open.what)} ${answer}`
      : answer;
  }

  private namesSettled(): boolean {
    return (
      this.last !== null &&
      this.settledAt !== null &&
      this.now() - this.settledAt < settledGraceMs
    );
  }

  private remember(ask: StartedAsk): void {
    this.last = ask;
    this.open = null;
    this.settledAt = this.now();
  }

  private queue(ask: StartedAsk): AskSpeech {
    this.waiting.push(ask);

    return { text: relayWords.startedAlsoWaiting(ask), opens: false };
  }

  private claim(ask: StartedAsk): AskSpeech {
    this.open = ask;
    this.last = ask;
    this.settledAt = null;

    return { text: relayWords.startedAnswer(ask), opens: true };
  }

  private known(ask: StartedAsk): boolean {
    const queued = this.waiting.some((item) =>
      same(item, ask.sessionId, ask.requestId),
    );

    return (
      queued ||
      (this.open !== null && same(this.open, ask.sessionId, ask.requestId))
    );
  }

  private drop(sessionId: string, requestId: string): void {
    const index = this.waiting.findIndex((item) =>
      same(item, sessionId, requestId),
    );

    if (index >= 0) this.waiting.splice(index, 1);
  }
}
