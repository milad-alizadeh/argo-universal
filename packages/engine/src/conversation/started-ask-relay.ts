import type { SessionHappening } from './session-link';
import type { AskSpeech, StartedAsk, StartedAsks } from './started-asks';

type StartedWaiting = Extract<SessionHappening, { type: 'started.waiting' }>;

type StartedSettled = Extract<SessionHappening, { type: 'started.settled' }>;

type AskRelay = {
  asks: StartedAsks;
  tell: (text: string) => void;
  opened: () => void;
  holding: () => boolean;
};

const toAsk = (happening: StartedWaiting): StartedAsk => ({
  sessionId: happening.sessionId,
  requestId: happening.requestId,
  title: happening.title,
  request: happening.request,
  what: happening.what,
  accepts: happening.accepts,
  choices: happening.choices,
});

/*
 * Speaks one Started Session Input request at a time (ADR-0064). The open request is the only one a yes or no
 * applies to. A second request is said as waiting and does not move the announcement. The Conversation's own
 * Permission request, while it waits, puts the open one back on the queue.
 */
export class StartedAskRelay {
  public constructor(private readonly relay: AskRelay) {}

  public arrive(happening: StartedWaiting): void {
    this.say(this.relay.asks.arrive(toAsk(happening), this.relay.holding()));
  }

  public settled({ sessionId, requestId }: StartedSettled): void {
    this.say(this.relay.asks.settled(sessionId, requestId));
  }

  public suspend(): void {
    this.relay.asks.suspend();
  }

  // Asks the next Started Session request once the Conversation's own Permission request is not waiting.
  public promote(): void {
    if (this.relay.holding()) return;
    this.say(this.relay.asks.promote());
  }

  private say(speech: AskSpeech | null): void {
    if (!speech) return;

    if (speech.opens) this.relay.opened();
    this.relay.tell(speech.text);
  }
}
