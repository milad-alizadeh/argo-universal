import type { AgentAccount } from '@repo/contracts';
import { errorToast } from '@repo/kit/error-toast';
import { useErrorToast } from '@repo/kit/primitives/overlays/toast';
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useResubscribeOnReconnect, useTRPC } from '#features/connection';

interface AgentAccountRead {
  // Absent until the Server has read it, or when it cannot.
  account: AgentAccount | undefined;
  // Reads again, so the running Sessions a Sign out names are current.
  reread: () => void;
  signOut: () => void;
}

type AccountSubject = Pick<AgentAccount, 'agent'>;

type AccountInput = AccountSubject | typeof skipToken;

// The cache key of a skipped read; nothing is ever written under it.
const noSubject: AccountSubject = { agent: '' };

const keyInput = (input: AccountInput): AccountSubject =>
  input === skipToken ? noSubject : input;

// Each change the Server streams replaces the cached Agent account, on every watching Device.
function useFollowAccount(input: AccountInput): void {
  const trpc = useTRPC();
  const cache = useQueryClient();
  const key = trpc.agent.getAccount.queryKey(keyInput(input));

  const subscription = useSubscription(
    trpc.agents.accountChanges.subscriptionOptions(input, {
      onData: (change: AgentAccount): void => {
        cache.setQueryData(key, change);
      },
    }),
  );

  useResubscribeOnReconnect(subscription);
}

export function useSignInWithAnotherAccount(): (
  agent: string,
  onSwitched: () => void,
) => void {
  const trpc = useTRPC();
  const cache = useQueryClient();

  const { mutate, error } = useMutation(
    trpc.agent.signInWithAnotherAccount.mutationOptions({
      onSuccess: (account): void => {
        cache.setQueryData(
          trpc.agent.getAccount.queryKey({ agent: account.agent }),
          account,
        );
      },
    }),
  );

  useErrorToast(errorToast('Could not sign in with another account', error));

  return (agent, onSwitched): void => {
    mutate({ agent }, { onSuccess: () => onSwitched() });
  };
}

function useSignOut(agent: string | undefined): () => void {
  const trpc = useTRPC();
  const cache = useQueryClient();

  const { mutate, error } = useMutation(
    trpc.agent.signOut.mutationOptions({
      onSuccess: (account): void => {
        cache.setQueryData(
          trpc.agent.getAccount.queryKey({ agent: account.agent }),
          account,
        );
      },
    }),
  );

  useErrorToast(errorToast('Could not sign out', error));

  return (): void => {
    if (agent) mutate({ agent });
  };
}

// The account an Installed Agent uses on the Server: read once, then followed.
export function useAgentAccount(agent: string | undefined): AgentAccountRead {
  const trpc = useTRPC();
  const input = agent ? { agent } : skipToken;
  const read = useQuery(trpc.agent.getAccount.queryOptions(input));

  useFollowAccount(input);

  return {
    account: read.data,
    reread: () => void read.refetch(),
    signOut: useSignOut(agent),
  };
}
