import type { ContentBlock } from '@repo/contracts';
import {
  type ErrorToast,
  useErrorToast,
} from '@repo/kit/primitives/overlays/toast';
import { useMutation } from '@tanstack/react-query';
import { useTRPC } from '#features/connection';

const creationFailed: ErrorToast = {
  title: "Couldn't send the Create PR request",
  message: 'Check the Connection, then try again.',
};

const prompt = [
  {
    type: 'text',
    text: "Use the /pr skill to create a pull request for this Session's changes. Prepare the branch and commit the relevant files as needed before opening the pull request, then attach it to this Session. If a pull request already exists for this branch, attach it instead.",
  },
] satisfies ContentBlock[];

export interface CreatePullRequestAction {
  onPress: () => void;
  disabled: boolean;
}

export function useCreatePullRequest(
  sessionId: string,
  onSuccess: () => void,
): CreatePullRequestAction {
  const trpc = useTRPC();

  // Taken apart so the action stays the same between renders: the mutation's result is a new object each time, while `mutate` is not.
  const { mutate, isPending, isError } = useMutation(
    trpc.session.submit.mutationOptions({ onSuccess }),
  );

  useErrorToast(isError ? creationFailed : undefined);

  return {
    disabled: isPending,
    onPress: (): void => mutate({ sessionId, prompt }),
  };
}
