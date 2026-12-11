import { queryOptions } from '@tanstack/react-query';

/*
 * This Device's running Screen share: the Session it was shared with. Null when nothing is shared. It runs until the
 * person stops it or the system ends it; Argo never stops it by itself. It is this App's own state, kept in the query
 * cache as the screen sight preference is, so every reader sees one value.
 */
export interface ScreenShare {
  sessionId: string;
}

export const screenShareQuery = queryOptions<ScreenShare | null>({
  queryKey: ['screen-share'],
  queryFn: () => null,
  initialData: null,
  staleTime: Infinity,
  gcTime: Infinity,
  networkMode: 'always',
});
