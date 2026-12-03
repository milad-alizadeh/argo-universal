import type * as React from 'react';
import { Text as Span } from 'react-native';
import type { ArrivingRunProps } from './arriving-run-props';

// A link's underline has a colour of its own, so it is hidden with the words.
const unseen = { color: 'transparent', textDecorationColor: 'transparent' };

/*
 * On iOS and Android a run that is fading in holds its place unseen, and a copy of its block fades it in over
 * that place (stacked-prose.tsx). A run is text inside a paragraph and not a view: fading it here drew the paragraph
 * again on every frame (docs/research/phone-performance.md). The web fades it in CSS (arriving-run.web.tsx).
 */
export function ArrivingRun({ children }: ArrivingRunProps): React.JSX.Element {
  return <Span style={unseen}>{children}</Span>;
}
