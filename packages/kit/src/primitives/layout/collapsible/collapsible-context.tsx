import { createContext } from 'react';

// A virtualized list measures a row again when its Collapsible asks, so the rows below move in the frame the content does.
export interface CollapsibleLayoutSync {
  syncLayout: () => void;
}

export const OpenContext = createContext(false);

// A disabled Collapsible has nothing to open, so its header draws no chevron.
export const DisabledContext = createContext(false);

export const CollapsibleLayoutSyncContext =
  createContext<CollapsibleLayoutSync | null>(null);

export const duration = 200;

export const movingContentStyle = {
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
} as const;

// Hides closed content from touches and assistive technology.
interface ContentAccessibility {
  pointerEvents: 'auto' | 'none';
  'aria-hidden': boolean;
  accessibilityElementsHidden: boolean;
  importantForAccessibility: 'auto' | 'no-hide-descendants';
}

export function contentAccessibility(open: boolean): ContentAccessibility {
  return {
    pointerEvents: open ? 'auto' : 'none',
    'aria-hidden': !open,
    accessibilityElementsHidden: !open,
    importantForAccessibility: open ? 'auto' : 'no-hide-descendants',
  };
}
