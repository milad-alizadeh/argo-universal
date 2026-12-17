import type { SessionOpenError } from '@repo/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { NewSessionAttempt } from '../types/new-session-attempt';
import type { SessionCalloutProps } from '../types/session-callout';
import {
  type OpenProblem,
  openCallout,
  openProblem,
  signsIn,
  turnCallout,
} from './session-callouts';
import type { SessionProblem } from './session-problem';

const signIn: SessionCalloutProps = { kind: 'loading' };

const openAgain = (): void => {};

const exited = 'Agent exited with status 1';

const openWith = (error: SessionOpenError): OpenProblem => ({
  type: 'open',
  error,
});

const signInError: SessionOpenError = { type: 'auth-required' };

const refused = openWith(signInError);

const failed = openWith({ type: 'failed', message: exited });

const turn = {
  type: 'turn',
  id: 'turn-end-1',
  description: 'Your sign-in expired.',
} as const;

describe('openProblem', () => {
  it.each<[string, NewSessionAttempt, OpenProblem | undefined]>([
    ['nothing while the open is fine', { status: 'idle' }, undefined],
    ['the failure', { status: 'failed', error: signInError }, refused],
    [
      'a running Retry over the failure',
      { status: 'retrying', error: signInError },
      { type: 'retrying' },
    ],
  ])('reads %s', (_, attempt, problem) => {
    expect(openProblem({ attempt })).toEqual(problem);
  });
});

const onTrust = (): void => {};

const onDecline = (): void => {};

const trust = (path: string): SessionCalloutProps => ({
  kind: 'trust',
  path,
  pending: false,
  declined: false,
  onTrust,
  onDecline,
});

describe('openCallout', () => {
  it.each<[string, OpenProblem, SessionCalloutProps]>([
    ['Loading… while Retry runs', { type: 'retrying' }, { kind: 'loading' }],
    ['the sign-in for a refused open', refused, signIn],
    [
      'the trust callout for a folder the Agent refused',
      { type: 'open', error: { type: 'trust-required', path: '/code/app' } },
      trust('/code/app'),
    ],
    [
      'Failed to Launch, whose Retry opens again',
      failed,
      { kind: 'launch', message: exited, onRetry: openAgain },
    ],
  ])('shows %s', (_, problem, callout) => {
    expect(openCallout(problem, { signIn, openAgain, trust })).toEqual(callout);
  });
});

describe('turnCallout', () => {
  it('shows the Agent words with Authenticate on a Turn that needs sign-in', () => {
    const callout = turnCallout(turn, {
      signIn,
      authenticating: undefined,
      onAuthenticate: () => {},
    });

    expect(callout).toMatchObject({ description: turn.description });
  });

  it('answers Authenticate with the Turn end it was pressed on', () => {
    const onAuthenticate = vi.fn<(turnEnd: string) => void>();

    const callout = turnCallout(turn, {
      signIn,
      authenticating: undefined,
      onAuthenticate,
    });

    if (callout.kind === 'auth-required') callout.onAuthenticate();

    expect(onAuthenticate).toHaveBeenCalledWith(turn.id);
  });

  it('shows the sign-in once Authenticate is pressed', () => {
    expect(
      turnCallout(turn, {
        signIn,
        authenticating: turn.id,
        onAuthenticate: () => {},
      }),
    ).toBe(signIn);
  });

  it('keeps the running sign-in on show when a newer Turn ends needing sign-in', () => {
    expect(
      turnCallout(
        { ...turn, id: 'newer-end' },
        { signIn, authenticating: turn.id, onAuthenticate: () => {} },
      ),
    ).toBe(signIn);
  });
});

describe('signsIn', () => {
  it.each<{
    label: string;
    problem: SessionProblem | undefined;
    authenticating?: string;
    expected: boolean;
  }>([
    { label: 'a refused open', problem: refused, expected: true },
    { label: 'a launch failure', problem: failed, expected: false },
    {
      label: 'a running Retry',
      problem: { type: 'retrying' },
      expected: false,
    },
    { label: 'a Turn before Authenticate', problem: turn, expected: false },
    {
      label: 'a Turn after its Authenticate',
      problem: turn,
      authenticating: turn.id,
      expected: true,
    },
    {
      label: 'a newer Turn while an older Turn’s sign-in runs',
      problem: { ...turn, id: 'newer-end' },
      authenticating: turn.id,
      expected: true,
    },
    { label: 'no problem', problem: undefined, expected: false },
  ])(
    'signs in for $label: $expected',
    ({ problem, authenticating, expected }) => {
      expect(signsIn(problem, authenticating)).toBe(expected);
    },
  );
});
