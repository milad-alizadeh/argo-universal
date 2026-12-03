import type * as React from 'react';
import { Text as Span } from 'react-native';
import type { ArrivingRunProps } from './arriving-run-props';

/*
 * As good as unseen, at one part in 255. Android's text draws a wholly transparent colour as no colour at all, in the
 * colour of the text around it, so the run would show at once under its fading copy.
 */
const unseenColor = '#00000001';

// A link's underline has a colour of its own, so it is hidden with the words.
const unseen = { color: unseenColor, textDecorationColor: unseenColor };

/*
 * On iOS and Android a run that is fading in holds its place unseen, and a copy of its block fades it in over
 * that place (stacked-prose.tsx). A run is text inside a paragraph and not a view: fading it here drew the paragraph
 * again on every frame (docs/research/phone-performance.md). The web fades it in CSS (arriving-run.web.tsx).
 */
export function ArrivingRun({ children }: ArrivingRunProps): React.JSX.Element {
  return <Span style={unseen}>{children}</Span>;
}
