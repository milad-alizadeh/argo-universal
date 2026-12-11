import type * as React from 'react';
import { useState } from 'react';
import { ProseLine, type ProseLineProps } from './prose-line';
import { StackedProse } from './stacked-prose';

/*
 * On iOS and Android prose that is written while it is on screen fades its arriving runs as copies laid over it
 * (stacked-prose.tsx). A block that was ever written keeps the frame the copies sit in, so the end of its last fade
 * does not draw its text again; a block drawn at rest, as nearly every block of a Feed is, is one text.
 */
export function ProseFade(props: ProseLineProps): React.JSX.Element {
  const [stacked, setStacked] = useState(props.arriving !== undefined);

  if (props.arriving && !stacked) setStacked(true);

  return stacked ? <StackedProse {...props} /> : <ProseLine {...props} />;
}
