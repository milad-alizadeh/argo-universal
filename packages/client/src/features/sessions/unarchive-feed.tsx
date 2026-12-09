import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';

type ShowUnarchived = (sessionId: string) => void;

interface UnarchiveFeed {
  show: ShowUnarchived;
  register: (sessionId: string, show: ShowUnarchived) => () => void;
}

const UnarchiveFeedContext = createContext<UnarchiveFeed | null>(null);

const absent: UnarchiveFeed = {
  show: () => {},
  register: () => (): void => {},
};

// The open Session page registers how to draw itself again. Unarchive, from the banner or the row, asks it to.
export function UnarchiveFeedProvider({
  children,
}: {
  children: ReactNode;
}): React.JSX.Element {
  const shown = useRef(new Map<string, ShowUnarchived>());

  const feed = useMemo<UnarchiveFeed>(
    () => ({
      show: (sessionId): void => {
        shown.current.get(sessionId)?.(sessionId);
      },
      register: (sessionId, show): (() => void) => {
        shown.current.set(sessionId, show);

        return (): void => {
          if (shown.current.get(sessionId) === show)
            shown.current.delete(sessionId);
        };
      },
    }),
    [],
  );

  return <UnarchiveFeedContext value={feed}>{children}</UnarchiveFeedContext>;
}

export function useUnarchiveFeed(): UnarchiveFeed {
  return use(UnarchiveFeedContext) ?? absent;
}

export function useShowUnarchivedSession(
  sessionId: string,
  reload: () => void,
): void {
  const feed = useUnarchiveFeed();
  const latest = useRef(reload);

  useEffect(() => {
    latest.current = reload;
  }, [reload]);

  const show = useCallback((): void => {
    latest.current();
  }, []);

  useEffect(() => feed.register(sessionId, show), [feed, sessionId, show]);
}
