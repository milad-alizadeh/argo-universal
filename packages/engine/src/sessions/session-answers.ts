import type {
  PendingPermission,
  PermissionOptionKind,
  SessionAnswerElicitationInput,
  SessionAnswerElicitationOutput,
  SessionAnswerPermissionInput,
  SessionAnswerPermissionOutput,
} from '@repo/contracts';
import {
  acceptedElicitationContent,
  validateElicitationAnswer,
  validatePermissionAnswer,
  waitingElicitation,
  waitingPermission,
} from './session-admission';
import { requireWritableSession, sendSessionCommand } from './session-command';
import type { SessionActorRef } from './session-machine';
import type { HandlerSources } from './session-sources';
import {
  spokenChoiceContent,
  spokenElicitationContent,
} from './spoken-elicitation';

type AnswerSources = HandlerSources<'readSession', 'admit' | 'session'>;

const findAnsweredSession = (
  sources: AnswerSources,
  sessionId: string,
): SessionActorRef | undefined => {
  sources.open.admit();
  requireWritableSession(sources.readSession(sessionId));

  return sources.open.session(sessionId);
};

export const answerSessionPermission = (
  sources: AnswerSources,
  input: SessionAnswerPermissionInput,
): SessionAnswerPermissionOutput => {
  const sessionActor = findAnsweredSession(sources, input.sessionId);
  validatePermissionAnswer(sessionActor, input);
  sendSessionCommand(sessionActor, {
    type: 'session.answerPermission',
    requestId: input.requestId,
    optionId: input.optionId,
  });

  return {};
};

// How a spoken answer landed: applied, too late because the request no longer waits, or not an option the Agent offered.
export type SpokenPermissionOutcome = 'answered' | 'settled' | 'not-offered';

type SpokenPermissionAnswer = {
  sessionId: string;
  requestId: string;
  kind: Extract<PermissionOptionKind, 'allow_once' | 'reject_once'>;
};

// The waiting request's option of the spoken kind, applied through the click's own procedure.
const answerWaiting = (
  sources: AnswerSources,
  request: PendingPermission,
  { sessionId, kind }: SpokenPermissionAnswer,
): SpokenPermissionOutcome => {
  const option = request.options.find((offered) => offered.kind === kind);

  if (!option) return 'not-offered';

  answerSessionPermission(sources, {
    sessionId,
    requestId: request.requestId,
    optionId: option.optionId,
  });

  return 'answered';
};

// A spoken answer (ADR-0064), for the request while it is the one waiting.
export const answerSessionPermissionBySpeech = (
  sources: AnswerSources,
  answer: SpokenPermissionAnswer,
): SpokenPermissionOutcome => {
  const { sessionId, requestId } = answer;
  const request = waitingPermission(sources.open.session(sessionId), requestId);

  return request ? answerWaiting(sources, request, answer) : 'settled';
};

// A spoken allow or reject, or the title of the option the person picked by name.
export type SpokenElicitationAnswer = 'allow' | 'reject' | { choose: string };

export type SpokenElicitationOutcome = SpokenPermissionOutcome | 'needs-screen';

type SpokenElicitation = {
  sessionId: string;
  requestId: string;
  kind: SpokenElicitationAnswer;
};

const declineElicitation = (
  sources: AnswerSources,
  answer: SpokenElicitation,
): SpokenElicitationOutcome => {
  answerSessionElicitation(sources, {
    sessionId: answer.sessionId,
    requestId: answer.requestId,
    action: 'decline',
  });

  return 'answered';
};

const acceptElicitation = (
  sources: AnswerSources,
  answer: SpokenElicitation,
  request: NonNullable<ReturnType<typeof waitingElicitation>>,
): SpokenElicitationOutcome => {
  const { kind } = answer;

  const content =
    typeof kind === 'object'
      ? spokenChoiceContent(request.requestedSchema, kind.choose)
      : spokenElicitationContent(request.requestedSchema);

  if (!content) return 'needs-screen';

  answerSessionElicitation(sources, {
    sessionId: answer.sessionId,
    requestId: answer.requestId,
    action: 'accept',
    content,
  });

  return 'answered';
};

// A spoken allow, reject or picked option for an Elicitation, through the click's procedure, while it is the one waiting.
export const answerSessionElicitationBySpeech = (
  sources: AnswerSources,
  answer: SpokenElicitation,
): SpokenElicitationOutcome => {
  const request = waitingElicitation(
    sources.open.session(answer.sessionId),
    answer.requestId,
  );

  if (!request) return 'settled';

  return answer.kind === 'reject'
    ? declineElicitation(sources, answer)
    : acceptElicitation(sources, answer, request);
};

export const answerSessionElicitation = (
  sources: AnswerSources,
  input: SessionAnswerElicitationInput,
): SessionAnswerElicitationOutput => {
  const sessionActor = findAnsweredSession(sources, input.sessionId);
  validateElicitationAnswer(sessionActor, input);
  sendSessionCommand(sessionActor, {
    type: 'session.answerElicitation',
    requestId: input.requestId,
    action: input.action,
    content: acceptedElicitationContent(sessionActor, input),
  });

  return {};
};
