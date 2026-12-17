import type { NewSessionAttempt } from '../types/new-session-attempt';
import type { SessionCalloutProps } from '../types/session-callout';
import type { TurnSignIn } from '../types/turn-sign-in';
import type { SessionProblem } from './session-problem';

type Problem<Type extends SessionProblem['type']> = Extract<
  SessionProblem,
  { type: Type }
>;

export type OpenProblem = Problem<'retrying' | 'open'>;

// New Session's open as a problem: a running Retry, or the failure it answers.
export const openProblem = ({
  attempt,
}: {
  attempt: NewSessionAttempt;
}): OpenProblem | undefined => {
  if (attempt.status === 'retrying') return { type: 'retrying' };

  return attempt.status === 'failed'
    ? { type: 'open', error: attempt.error }
    : undefined;
};

export interface OpenAnswers {
  // The sign-in callout: Loading… until the Agent's methods arrive.
  signIn: SessionCalloutProps;
  openAgain: () => void;
  // The trust callout for a folder the Agent refused.
  trust: (path: string) => SessionCalloutProps;
}

// A running Retry shows Loading…; a refused open, the sign-in or Failed to Launch.
export const openCallout = (
  problem: OpenProblem,
  { signIn, openAgain, trust }: OpenAnswers,
): SessionCalloutProps => {
  if (problem.type === 'retrying') return { kind: 'loading' };

  const { error } = problem;

  if (error.type === 'trust-required') return trust(error.path);

  return error.type === 'failed'
    ? { kind: 'launch', message: error.message, onRetry: openAgain }
    : signIn;
};

export interface TurnAnswers extends Pick<TurnSignIn, 'authenticating'> {
  signIn: SessionCalloutProps;
  onAuthenticate: (turnEnd: string) => void;
}

/*
 * Authenticate on an `auth_required` Turn's card swaps the card for the sign-in. A Turn that ends
 * `auth_required` while that sign-in runs keeps it on show, so its finish answers the newer Turn.
 */
export const turnCallout = (
  problem: Problem<'turn'>,
  answers: TurnAnswers,
): SessionCalloutProps =>
  answers.authenticating === undefined
    ? {
        kind: 'auth-required',
        description: problem.description,
        onAuthenticate: () => answers.onAuthenticate(problem.id),
      }
    : answers.signIn;

const refusedForSignIn = (problem: SessionProblem | undefined): boolean =>
  problem?.type === 'open' && problem.error.type === 'auth-required';

const turnSigningIn = (
  problem: SessionProblem | undefined,
  authenticating: string | undefined,
): boolean => problem?.type === 'turn' && authenticating !== undefined;

// The sign-in a problem asks for: a refused open, or an `auth_required` Turn while a Turn's sign-in runs.
export const signsIn = (
  problem: SessionProblem | undefined,
  authenticating?: string,
): boolean =>
  refusedForSignIn(problem) || turnSigningIn(problem, authenticating);
