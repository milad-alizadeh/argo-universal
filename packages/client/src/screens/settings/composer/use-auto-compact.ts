import type { AutoCompactSetting } from '@repo/contracts';
import { errorToast } from '@repo/kit/error-toast';
import { useErrorToast } from '@repo/kit/primitives/overlays/toast';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTRPC } from '#features/connection';

export interface AutoCompact {
  // Undefined until the Server has answered.
  setting: AutoCompactSetting | undefined;
  choose: (setting: AutoCompactSetting) => void;
}

// The context token count at which Sessions compact on their own, kept on the Server (ADR-0081).
export function useAutoCompact(): AutoCompact {
  const trpc = useTRPC();
  const cache = useQueryClient();
  const { data } = useQuery(trpc.agent.getAutoCompact.queryOptions());

  const change = useMutation(
    trpc.agent.setAutoCompact.mutationOptions({
      onSuccess: (saved) =>
        cache.setQueryData(trpc.agent.getAutoCompact.queryKey(), saved),
    }),
  );

  useErrorToast(errorToast('Could not save Auto-compact', change.error));

  return { setting: data, choose: (setting) => change.mutate(setting) };
}
