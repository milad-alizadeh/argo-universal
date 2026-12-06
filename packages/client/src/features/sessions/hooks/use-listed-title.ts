import { useQueryClient } from '@tanstack/react-query';
import { useTRPC } from '#features/connection';
import { listedSession } from '../api/listed-session';

// The title this Server's Sessions list drew for a Session, so its page is titled before the Feed opens. Read once from the lists the cache holds; the open Session's own title follows.
export function useListedTitle(sessionId: string): string | undefined {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  return listedSession(queryClient, trpc.session.list.pathFilter(), sessionId)
    ?.title;
}
