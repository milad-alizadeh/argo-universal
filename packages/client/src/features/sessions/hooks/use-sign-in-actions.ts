import type { AgentAuthenticateOutput } from '@repo/contracts';
import { skipToken, type SkipToken, useMutation } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { Linking } from 'react-native';
import { useTRPC, useTRPCClient } from '#features/connection';
import type { SignInActions } from './sign-in-terminal';

export { terminalOf } from './sign-in-terminal';

export interface SignInSubject {
  agent: string;
  projectId: string;
}

const noSubject: SignInSubject = { agent: '', projectId: '' };

// The subject's input, or an empty one while nothing is followed and no action can run.
export const inputOf = (followed: SignInSubject | SkipToken): SignInSubject =>
  followed === skipToken ? noSubject : followed;

export type { SignInActions } from './sign-in-terminal';

// Actions run only while the callout shows, so the subject is there.
export function useSignInActions(
  followed: SignInSubject | SkipToken,
): SignInActions {
  const subject = inputOf(followed);
  const trpc = useTRPC();
  const cancel = useMutation(trpc.agents.cancelAuthenticate.mutationOptions());

  return {
    ...useAuthenticate(subject),
    cancel: () => cancel.mutate(subject),
    ...useTerminalActions(subject),
    openPage: (url) => void Linking.openURL(url),
  };
}

const failureOf = (outcome: AgentAuthenticateOutput): string | undefined =>
  outcome.status === 'failed' ? outcome.message : undefined;

interface Answers {
  onMutate: () => void;
  onSuccess: (outcome: AgentAuthenticateOutput) => void;
}

const answeredBy = (setFailure: (failure?: string) => void): Answers => ({
  onMutate: () => setFailure(undefined),
  onSuccess: (outcome) => setFailure(failureOf(outcome)),
});

// An attempt answers when it settles: a failed one says why, and the next one clears it.
function useAuthenticate(
  subject: SignInSubject,
): Pick<SignInActions, 'authenticate' | 'failure'> {
  const trpc = useTRPC();
  const [failure, setFailure] = useState<string>();

  const authenticate = useMutation(
    trpc.agents.authenticate.mutationOptions(answeredBy(setFailure)),
  );

  return {
    authenticate: (methodId) => authenticate.mutate({ ...subject, methodId }),
    failure,
  };
}

function useTerminalActions({
  agent,
  projectId,
}: SignInSubject): Pick<SignInActions, 'output' | 'input'> {
  const client = useTRPCClient();

  const output = useCallback<SignInActions['output']>(
    (cursor, receive, fail) => {
      const subscription = client.agents.authTerminalOutput.subscribe(
        { agent, projectId, cursor },
        {
          onData: (value) => receive('id' in value ? value.data : value),
          onError: fail,
        },
      );

      return (): void => subscription.unsubscribe();
    },
    [agent, client, projectId],
  );

  return {
    output,
    input: (input) =>
      client.agents.authTerminalInput.mutate({ agent, projectId, input }),
  };
}
