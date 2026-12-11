import type * as React from 'react';
import { useState } from 'react';
import { ProseLine, type ProseLineProps } from './prose-line';

/*
 * On the web each arriving run is its own span and fades in with CSS (arriving-run.web.tsx), so prose draws as one
 * text. The pacer releases text in words (paced-text.ts), so the runs arrive as a stream does. A block that began
 * while being written keeps its text host once the reveal ends (text-element.web.tsx); history starts settled.
 */
export function ProseFade(line: ProseLineProps): React.JSX.Element {
  const [keepLocaleOnAppend] = useState(line.arriving !== undefined);

  return <ProseLine {...line} keepLocaleOnAppend={keepLocaleOnAppend} />;
}
