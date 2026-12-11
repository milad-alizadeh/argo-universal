import type * as React from 'react';
import { Text as Span } from 'react-native';
import type { ArrivingRunProps } from './arriving-run-props';

// The fade of streamed words, on the curve and for the time ChatGPT's take (reveal-timing.web.ts).
export const arrivingFadeClassName =
  'animate-in fade-in-0 duration-700 ease-streaming-text motion-reduce:animate-none';

// One fade as the run mounts, played by the browser: it costs no render, and text that stays on screen never plays it again.
export function ArrivingRun({ children }: ArrivingRunProps): React.JSX.Element {
  return (
    <Span testID="arriving-text" className={arrivingFadeClassName}>
      {children}
    </Span>
  );
}
