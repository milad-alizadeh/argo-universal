import { withVoiceInstruction } from '../feed';
import { AgentWords } from './agent-words';
import type { RelayCall, VoiceSay } from './conversation-types';
import { HeldSpeech } from './held-speech';
import { PersonTurns, type PersonWords } from './person-turns';
import type { ConversationProviderEvent } from './provider';
import { relayWords } from './relay-words';
import { SentPrompts, type SentPrompt } from './sent-prompts';
import type {
  PromptOutcome,
  SessionHappening,
  ConversationSessions,
} from './session-link';
import { SpokenConsent } from './spoken-consent';
import { isStopRequest, stopWork } from './spoken-stop';
import { StartedAskRelay } from './started-ask-relay';
import { StartedAsks } from './started-asks';
import { isTold, isUrgentNews, speechOf } from './started-speech';
import {
  isPermissionHappening,
  WaitingPermission,
  type PermissionHappening,
} from './waiting-permission';

type Speak = (say: VoiceSay) => void;

type HandOver = 'delegated' | 'completed' | 'recovered';

// GPT-Live often hands over work before the final transcript arrives (ADR-0064).
const finalTranscriptWaitMs = 750;

const shortAnswer = /^(?:yes|yeah|yep|yup|ok|okay)[.!]*$/iu;

const hangUpCommands = new Set([
  'hang up',
  'end this conversation',
  'end the conversation',
  'end this call',
  'end the call',
]);

function isGoodbye(text: string): boolean {
  const words = text
    .toLowerCase()
    .replace(/[.!]$/u, '')
    .split(/\s+/u)
    .join(' ');

  if (words === 'bye' || words === 'goodbye') return true;

  return hangUpCommands.has(
    words
      .replace(/^goodbye,? /u, '')
      .replace(/^please /u, '')
      .replace(/,? please$/u, ''),
  );
}

// What the relay reports back to the call: what the voice should be told, and whether a Prompt it sent is still at work.
export interface RelayReports {
  speak: Speak;
  turnsRunning: (running: boolean) => void;
  hangUp: () => void;
}

/*
 * One Conversation's go-between for its Session (ADR-0064): what the person asks for becomes a Prompt, and what the Agent
 * says, and when its Turn ends or fails, goes back to the voice. Tool output never does.
 */
export class AgentRelay {
  private readonly prompts = new SentPrompts();
  private readonly permission = new WaitingPermission();
  private readonly asks = new StartedAsks();
  private readonly words: AgentWords;
  private readonly held: HeldSpeech;
  private readonly spoken: SpokenConsent;
  private readonly started: StartedAskRelay;
  private readonly turns = new PersonTurns();
  private closed = false;
  private workOrder: Promise<unknown> = Promise.resolve();
  private readonly handOvers = new Map<string, HandOver>();

  public constructor(
    private readonly sessions: ConversationSessions,
    private readonly call: RelayCall,
    private readonly reports: RelayReports,
  ) {
    this.held = new HeldSpeech(reports.speak);
    this.words = new AgentWords((say, handedOver) =>
      this.held.say(say, handedOver),
    );
    this.spoken = new SpokenConsent({
      sessions,
      sessionId: call.sessionId,
      permission: this.permission,
      started: this.asks,
      turns: this.turns,
    });
    this.started = new StartedAskRelay({
      asks: this.asks,
      tell: (text): void => this.words.tell(text, 'speak', 'urgent'),
      opened: (): void => this.openedAsk(),
      holding: (): boolean => this.permission.holding,
    });
  }

  // A Started Session request became the spoken target: the previous five seconds of naming end.
  private openedAsk(): void {
    this.permission.releaseSettled();
    this.words.takeQuestion();
    this.spoken.announced();
  }

  /*
   * The person asked for work, answered a Permission request, or said "stop": the Agent gets the work, the request its
   * answer or the Turn is cancelled, and the voice is told what happened. `turnId` is the person's turn it was heard in.
   */
  public async request(
    requestId: string,
    text: string,
    turnId?: string,
  ): Promise<void> {
    if (this.alreadyRecovered(turnId)) {
      this.reports.speak({
        kind: 'reply',
        requestId,
        text: 'Argo already handled this reply.',
        delivery: 'background',
      });

      return;
    }

    const control = this.spoken.answer(text, turnId);

    if (control) return this.reply(requestId, await control);

    const fullText = await this.orderedWorkText(text, turnId);

    if (this.closed) return;

    const outcome = isStopRequest(fullText)
      ? await stopWork(this.sessions, this.call.sessionId)
      : this.permission.answering(
          this.asks.covering(await this.work(fullText), fullText),
          fullText,
        );

    this.reply(requestId, outcome);
  }

  private alreadyRecovered(turnId: string | undefined): boolean {
    const prior = turnId === undefined ? undefined : this.handOvers.get(turnId);

    if (prior === 'recovered') return true;

    if (prior === undefined) this.words.takeQuestion();

    if (turnId !== undefined) this.handOvers.set(turnId, 'delegated');

    return false;
  }

  // Match the full utterance before dispatching, in the order the provider handed requests over.
  private orderedWorkText(
    text: string,
    turnId: string | undefined,
  ): Promise<string> {
    const heard =
      turnId === undefined
        ? null
        : this.turns.workText(turnId, finalTranscriptWaitMs);

    const ordered = this.workOrder.then(async () => (await heard) ?? text);

    this.workOrder = ordered;

    return ordered;
  }

  public hearSpeech(event: ConversationProviderEvent): void {
    this.held.heard(event);
  }

  public say(say: VoiceSay): void {
    this.held.say(say);
  }

  public personSaid(words: PersonWords): void {
    this.turns.heard(words);
  }

  // The turn may have begun before the voice asked, so its words answer no request.
  public turnStartMissed(turnId: string): void {
    this.turns.startMissed(turnId);
  }

  // GPT-Live sometimes transcribes a reply, then only acknowledges it locally.
  public async personTurnCompleted({
    id,
    text,
  }: {
    id: string;
    text: string;
  }): Promise<void> {
    this.turns.completedTurn(id, text);

    if (this.handOvers.has(id)) return;

    this.handOvers.set(id, 'completed');

    if (isGoodbye(text)) return this.reports.hangUp();

    const asked = this.words.takeQuestion();

    // Spoken answers still need a provider hand-over and the spoken consent checks.
    if (
      !asked ||
      this.permission.announced ||
      this.asks.announced ||
      !shortAnswer.test(text)
    )
      return;

    this.handOvers.set(id, 'recovered');

    const outcome = await this.work(text);

    const sent =
      outcome === relayWords.started || outcome === relayWords.steered;

    this.words.tell(outcome, sent ? 'background' : 'speak', 'urgent');
  }

  // The call ended: nothing the person said applies any more.
  public close(): void {
    this.closed = true;
    this.spoken.close();
    this.held.close();
  }

  // Sends the Agent a Prompt and answers with what the voice is told of where it landed.
  private work(text: string): Promise<string> {
    // Counted before the Prompt is answered, so the call never idles between the request and its Turn.
    const prompt = this.prompts.send();

    if (prompt.startedRunning) this.reports.turnsRunning(true);

    return this.sessions
      .prompt(
        this.call.sessionId,
        prompt.instructs ? withVoiceInstruction(text) : text,
      )
      .then(
        (outcome: PromptOutcome) => this.sent(prompt, outcome),
        (error: Error) => {
          this.changed(prompt.rejected());

          return relayWords.unsent(error.message);
        },
      );
  }

  public happened(happening: SessionHappening): void {
    if (happening.type === 'turn.ended') {
      this.permission.turnEnded();
      this.started.promote();

      return this.words.turnEnded(happening);
    }

    if (isPermissionHappening(happening))
      return this.permissionHeard(happening);

    if (happening.type === 'started.waiting')
      return this.started.arrive(happening);

    if (happening.type === 'started.settled')
      return this.started.settled(happening);

    this.wordsHeard(happening);
  }

  // A question its Session asks, or news of a Session or Agent it started, is spoken as it comes.
  private wordsHeard(
    happening: Exclude<
      SessionHappening,
      | { type: 'turn.ended' }
      | PermissionHappening
      | { type: 'started.waiting' | 'started.settled' }
    >,
  ): void {
    if (happening.type === 'elicitation.settled') return;

    if (happening.type === 'elicitation.waiting') this.words.takeQuestion();

    if (isTold(happening))
      this.words.tell(
        speechOf(happening),
        'speak',
        isUrgentNews(happening) ? 'urgent' : 'tell',
      );
    else this.words.said(happening);
  }

  private permissionHeard(happening: PermissionHappening): void {
    const announcement = this.permission.heard(happening);

    if (announcement === null) return this.started.promote();

    this.started.suspend();
    this.words.takeQuestion();
    this.spoken.announced();
    this.words.tell(announcement, 'speak', 'permission');
  }

  // What the voice is told of a Prompt that reached the Session; a queued one waits for its Turn before it counts.
  private sent(prompt: SentPrompt, outcome: PromptOutcome): string {
    if (outcome.status !== 'queued') {
      this.changed(prompt.started());
      void outcome.started.then(
        (started) => started || this.changed(prompt.neverStarted()),
      );
      this.endsWith(prompt, outcome);

      return relayWords[outcome.status];
    }

    this.changed(prompt.queued());
    void outcome.started.then((started) => {
      if (!started) return this.changed(prompt.neverStarted());

      this.changed(prompt.started());
      this.endsWith(prompt, outcome);
    });

    return outcome.notSteered === null
      ? relayWords.queued
      : relayWords.notSteered(outcome.notSteered);
  }

  private endsWith(prompt: SentPrompt, { ended }: PromptOutcome): void {
    void ended.then(() => this.changed(prompt.ended()));
  }

  // Reports what the call has running when a change flipped it.
  private changed(flipped: boolean): void {
    if (flipped) this.reports.turnsRunning(this.prompts.running);
  }

  private reply(requestId: string, text: string): void {
    this.reports.speak({ kind: 'reply', requestId, text, delivery: 'speak' });
  }
}
