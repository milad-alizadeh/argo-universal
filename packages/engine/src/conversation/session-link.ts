import type { AppScreenshotResult } from '@repo/contracts/operations';
import type { SpokenRequest } from './relay-words';

/*
 * What the Conversation needs of its Session, and nothing else: it sends the Session Prompts, hears the words and
 * Permission requests in its Feed and hears from the Session when each Turn ends.
 * The Engine's router attaches it once Sessions exist, as an event to the call machine; a call reads it when it starts.
 */

// What happened in the Session that the voice is told about.
export type SessionHappening =
  // An Agent message settled; its text is as stored, marks included. `turnless` is one said outside any Turn, which no Turn end follows.
  | {
      type: 'agent.message';
      turnId?: string;
      id: string;
      text: string;
      turnless: boolean;
      voicePrompted?: true;
    }
  // The person typed a Prompt to the Session.
  | { type: 'person.typed'; text: string }
  // A Permission request is waiting for the person's answer, described in plain words: never the request itself.
  | ({ type: 'permission.waiting'; requestId: string } & SpokenRequest)
  /*
   * An Elicitation is waiting for the person's answer. `message` is what it asks.
   * `accepts` is true when a spoken allow can submit the form's defaults. `choices` are the titles of the options of a
   * form whose one choice a spoken pick answers, in order; empty for any other form.
   */
  | {
      type: 'elicitation.waiting';
      requestId: string;
      message: string;
      accepts: boolean;
      choices: string[];
    }
  // The waiting Elicitation no longer waits.
  | { type: 'elicitation.settled'; requestId: string }
  // The waiting Permission request no longer waits: it was answered, or its Turn ended.
  | { type: 'permission.settled'; requestId: string }
  // A Turn ended; `error` is the message of a Turn that failed.
  | { type: 'turn.ended'; stopReason: string; error: string | null }
  // A Turn of a Session the Conversation's Session started ended; `last` is what its Agent said last that the voice may say.
  | {
      type: 'started.ended';
      title: string;
      last: string | null;
      stopReason: string;
      error: string | null;
    }
  // A Session the Conversation's Session started waits on the person; `what` is the Permission request's title or the question.
  | {
      type: 'started.waiting';
      sessionId: string;
      requestId: string;
      title: string;
      request: 'permission' | 'elicitation';
      what: string;
      accepts: boolean;
      choices: string[];
    }
  // That Started Session's Input request no longer waits.
  | { type: 'started.settled'; sessionId: string; requestId: string }
  // An Agent the Conversation's Session started finished.
  | { type: 'agent.ended'; title: string | null; stopReason: string | null };

/*
 * How a request for work reached the Session: it started a Turn, was steered into the running one, or waits behind
 * running work; `notSteered` says why a Prompt that could have steered waits instead. `started` settles true once a
 * Turn holds the Prompt, or false when it left the queue without one; `ended` settles once the Turn holding it ended,
 * with that Turn's id, or with null when none did. Neither rejects.
 */
export type PromptOutcome = {
  started: Promise<boolean>;
  ended: Promise<string | null>;
} & (
  | { status: 'started' | 'steered' }
  | { status: 'queued'; notSteered: string | null }
);

// A Notice the call writes into its Session's Feed.
export interface ConversationNotice {
  title: string;
  description: string;
}

// The two answers speech may give a Permission request; always-allow is only a click (ADR-0044).
export type SpokenPermissionAnswer = 'allow_once' | 'reject_once';

// A spoken allow or reject of an Elicitation, or the title of the option the person picked by name.
export type SpokenElicitationAnswer = 'allow' | 'reject' | { choose: string };

// How a spoken answer landed: applied, too late because the request no longer waits, or not an option the Agent offered.
type SpokenAnswerOutcome = 'answered' | 'settled' | 'not-offered';

// A spoken allow on an Elicitation whose form still needs an answer the person would give on screen.
export type SpokenApplyOutcome = SpokenAnswerOutcome | 'needs-screen';

export interface ConversationSessions {
  // Sends the Session a Prompt from the Conversation.
  prompt: (sessionId: string, text: string) => Promise<PromptOutcome>;
  // Cancels the Session's running Turn as the Stop button does; resolves false when no Turn runs.
  stop: (sessionId: string) => Promise<boolean>;
  // Answers the Session's waiting Permission request as the person's click does, with the option of that kind.
  answer: (
    sessionId: string,
    requestId: string,
    answer: SpokenPermissionAnswer,
  ) => Promise<SpokenAnswerOutcome>;
  // Answers the Session's waiting Elicitation as the person's click does: decline, accept with the form's defaults, or pick the option with that title.
  answerElicitation: (
    sessionId: string,
    requestId: string,
    answer: SpokenElicitationAnswer,
  ) => Promise<SpokenApplyOutcome>;
  // Listens to the Session's Feed words and Turn ends; the returned function stops listening.
  watch: (
    sessionId: string,
    listener: (happening: SessionHappening) => void,
  ) => () => void;
  // Writes a Notice into the Session's Feed.
  notice: (sessionId: string, notice: ConversationNotice) => void;
  // Asks the App for a picture of the person's whole screen on the call's behalf; it writes the capture's Notice itself.
  capture: (sessionId: string) => Promise<AppScreenshotResult>;
}

const unreachable = 'The Session cannot be reached';

// What a call has before Sessions are attached: nothing to send to, nothing to hear, nowhere to write.
export const detachedSessions: ConversationSessions = {
  prompt: () => Promise.reject(new Error(unreachable)),
  stop: () => Promise.reject(new Error(unreachable)),
  answer: () => Promise.reject(new Error(unreachable)),
  answerElicitation: () => Promise.reject(new Error(unreachable)),
  watch: () => (): void => {},
  notice: () => {},
  capture: () => Promise.reject(new Error(unreachable)),
};
