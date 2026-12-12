import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useTRPC } from '#features/connection';
import { useScreenFocused } from '#lib/product/navigation/navigation';

function subscribeAppState(changed: () => void): () => void {
  const subscription = AppState.addEventListener('change', changed);

  return (): void => subscription.remove();
}

// A backgrounded App or hidden browser tab shows nothing, so it sees nothing. Unlike notifications, focus does not count: a visible, unfocused window still shows the Feed.
const appShown = (): boolean => AppState.currentState === 'active';

const useAppShown = (): boolean =>
  useSyncExternalStore(subscribeAppState, appShown);

// A refused call, such as while the Engine restarts, tries again with backoff; raising the seen revision twice is harmless.
const markSeenRetries = 3;

// Keep mutation updates inside this component so acknowledgements don't redraw the Session.
export function MarkFeedSeen({
  sessionId,
  revision,
}: {
  sessionId: string;
  revision: number;
}): null {
  const trpc = useTRPC();

  const { mutate, isPending } = useMutation(
    trpc.session.markSeen.mutationOptions({ retry: markSeenRetries }),
  );

  const sentRevision = useRef(0);

  // While text streams, the latest revision goes when the last call settles.
  useEffect(() => {
    if (isPending || revision <= sentRevision.current) return;
    sentRevision.current = revision;
    mutate({ sessionId, revision });
  }, [isPending, revision, sessionId, mutate]);

  return null;
}

// Only the focused page shows its Feed: not iOS's long-press preview, nor the page Link preloads behind it while the preview is open.
export function usePageShown(preview: boolean): boolean {
  const focused = useScreenFocused();
  const appShown = useAppShown();

  return focused && appShown && !preview;
}

interface SeenFeed {
  revision: number;
  onAtEndChange: (atEnd: boolean) => void;
}

// The newest revision the reader has seen while the Feed's end is on screen.
export function useMarkSeen(revision: number, preview: boolean): SeenFeed {
  const [atEnd, setAtEnd] = useState(false);
  const shown = usePageShown(preview);

  return { revision: atEnd && shown ? revision : 0, onAtEndChange: setAtEnd };
}
