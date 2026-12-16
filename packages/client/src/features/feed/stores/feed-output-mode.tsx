import type * as React from 'react';
import { createContext, type ReactNode, use, useState } from 'react';

// How much of each command the Feed shows: its line alone, or its line and what it printed.
export type FeedOutputMode = 'compact' | 'expanded';

interface FeedOutputModeValue {
  outputMode: FeedOutputMode;
  setOutputMode: (outputMode: FeedOutputMode) => void;
}

const FeedOutputModeContext = createContext<FeedOutputModeValue | null>(null);

// One choice for the whole Feed, so switching it on one transcript switches every one.
export function FeedOutputModeProvider({
  initialOutputMode = 'compact',
  children,
}: {
  initialOutputMode?: FeedOutputMode;
  children: ReactNode;
}): React.JSX.Element {
  const [outputMode, setOutputMode] = useState(initialOutputMode);

  return (
    <FeedOutputModeContext.Provider value={{ outputMode, setOutputMode }}>
      {children}
    </FeedOutputModeContext.Provider>
  );
}

// Outside a Feed, as in a row's own story, a transcript keeps its own choice.
export function useFeedOutputMode(
  initialOutputMode: FeedOutputMode = 'compact',
): FeedOutputModeValue {
  const shared = use(FeedOutputModeContext);
  const [outputMode, setOutputMode] = useState(initialOutputMode);

  return shared ?? { outputMode, setOutputMode };
}

// Whether the Feed shares one output mode, so a group can open for it.
export const useSharedFeedOutputMode = (): FeedOutputMode | undefined =>
  use(FeedOutputModeContext)?.outputMode;
