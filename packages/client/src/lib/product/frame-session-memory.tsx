import type { ReactNode } from 'react';
import { createContext, use, useState } from 'react';
import { useServerScope } from './server-scope';
import { SessionMemory, useSessionMemory } from './session-memory';

// The open tabs, each a section's key, in the order they opened, and the one shown; no tabs means the Inspector is closed.
export interface SessionPanelsState {
  tabs: readonly string[];
  shown?: string;
  // How often a card asked each tab to start over at its first page, as a Change row asks Changes for its detail after Files was picked.
  requests?: Readonly<Record<string, number>>;
  // The tabs a closed Inspector held, which it opens with again; only closing each tab by hand forgets them.
  hidden?: HiddenPanels;
}

type HiddenPanels = Pick<SessionPanelsState, 'tabs' | 'shown'>;

export type WorkbenchIntent = 'auto' | 'shown' | 'hidden';

interface SessionPanelValues {
  tabs: SessionPanelsState;
  expanded: boolean;
  workbench: WorkbenchIntent;
  closedCards: readonly string[];
}

export const noSessionPanels: SessionPanelsState = { tabs: [] };

const initial: SessionPanelValues = {
  tabs: noSessionPanels,
  expanded: false,
  workbench: 'auto',
  closedCards: [],
};

type FrameMemory = {
  [Field in keyof SessionPanelValues]: SessionMemory<SessionPanelValues[Field]>;
};

const createFrameMemory = (): FrameMemory => ({
  tabs: new SessionMemory(initial.tabs),
  expanded: new SessionMemory(initial.expanded),
  workbench: new SessionMemory(initial.workbench),
  closedCards: new SessionMemory(initial.closedCards),
});

const FrameSessionMemory = createContext<FrameMemory | null>(null);

// The Frame remembers each Server's panels when the Server's navigator remounts.
export function FrameSessionMemoryProvider({
  children,
}: {
  children: ReactNode;
}): React.JSX.Element {
  const [memory] = useState(createFrameMemory);

  return <FrameSessionMemory value={memory}>{children}</FrameSessionMemory>;
}

export function useFrameSessionMemory<Field extends keyof SessionPanelValues>(
  field: Field,
  sessionId: string | undefined,
): ReturnType<typeof useSessionMemory<SessionPanelValues[Field]>> {
  const owner = use(FrameSessionMemory);
  const { id: serverId } = useServerScope();
  const [fallback] = useState(() => new SessionMemory(initial[field]));
  const key = JSON.stringify([serverId, sessionId]);

  const memory =
    sessionId === undefined ? fallback : (owner?.[field] ?? fallback);

  return useSessionMemory(memory, key);
}
