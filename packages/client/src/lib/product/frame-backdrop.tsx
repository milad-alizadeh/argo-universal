import type { ReactNode } from 'react';

// Phones draw the glow inside the Session screen; only the desktop and web frame hold a backdrop under every pane.
export function FrameBackdrop({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  return children;
}

export function InFrameBackdrop({
  children,
}: {
  children: ReactNode;
  conversation?: { active: boolean; level?: () => number; muted?: boolean };
}): ReactNode {
  return children;
}

export function ConversationStartWave(_props: {
  source: DOMRectReadOnly;
  onFinish: () => void;
}): null {
  return null;
}
