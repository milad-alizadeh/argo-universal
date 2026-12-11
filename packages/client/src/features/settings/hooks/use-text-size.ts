import { useEffect, useSyncExternalStore } from 'react';
import {
  applyTextSize,
  chooseTextSize,
  currentTextSize,
  defaultTextSize,
  stepTextSize,
  subscribeTextSize,
} from '../stores/text-size';

export interface TextSizeChoice {
  size: number;
  choose: (size: number) => void;
}

// The size this page draws, and a choice that applies at once and is kept for the next start.
export function useTextSizeChoice(): TextSizeChoice {
  const size = useSyncExternalStore<number>(
    subscribeTextSize,
    currentTextSize,
    () => defaultTextSize,
  );

  return { size, choose: chooseTextSize };
}

/*
 * Draws the remembered text size once the page is up, then steps it with the View menu's keys on the desktop App.
 * Web browsers keep their own zoom, and their keys never reach the page, so the listener waits for the bridge.
 */
export function useTextSizeKeys(): void {
  useEffect(() => {
    applyTextSize(currentTextSize());

    return globalThis.window?.argo?.textSize?.onKey((key) => {
      chooseTextSize(stepTextSize(currentTextSize(), key));
    });
  }, []);
}
