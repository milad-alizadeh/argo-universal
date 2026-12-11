import { createContext, type ComponentType, type ReactNode } from 'react';
import type { StageMark } from '#kit/stage-marks';

// What a link is marked with: the icon drawn before it, in the tone its label takes too, as the Session row draws a Change.
export type LinkMark = Pick<StageMark, 'icon' | 'tone'>;

// Marks the App keeps current: a link says it is drawn, and its mark is whatever the App holds for it now.
export type LiveLinkMarks = {
  of: ReadonlyMap<string, LinkMark | null>;
  track: (href: string) => void;
};

export type LinkPreviewContentProps = {
  href: string;
  children: (card: ReactNode) => ReactNode;
};

export type LinkPreviewSource = {
  Content?: ComponentType<LinkPreviewContentProps>;
  marks?: LiveLinkMarks;
};

// Server access and card content belong to the App; the overlay owns only hover behaviour.
export const LinkPreviewContext = createContext<LinkPreviewSource | null>(null);

// The tone of the mark before a link, so its label takes the same tone; null for an unmarked link.
export const LinkToneContext = createContext<LinkMark['tone'] | null>(null);
