import type * as React from 'react';
import { Path } from 'react-native-svg';
import { SvgSymbolFrame, type SvgSymbolProps } from './svg-symbol-frame';

/*
 * A workflow: four rounded squares, the last one filled. The Android drawing fills strokes only, so the filled
 * square is a ring inside its outline and a dot at its middle.
 */
export function WorkflowIcon(props: SvgSymbolProps): React.JSX.Element {
  return (
    <SvgSymbolFrame {...props}>
      <Path d="M5 3h3.5a2 2 0 0 1 2 2v3.5a2 2 0 0 1 -2 2h-3.5a2 2 0 0 1 -2 -2v-3.5a2 2 0 0 1 2 -2z" />
      <Path d="M15.5 3h3.5a2 2 0 0 1 2 2v3.5a2 2 0 0 1 -2 2h-3.5a2 2 0 0 1 -2 -2v-3.5a2 2 0 0 1 2 -2z" />
      <Path d="M5 13.5h3.5a2 2 0 0 1 2 2v3.5a2 2 0 0 1 -2 2h-3.5a2 2 0 0 1 -2 -2v-3.5a2 2 0 0 1 2 -2z" />
      <Path d="M15.5 13.5h3.5a2 2 0 0 1 2 2v3.5a2 2 0 0 1 -2 2h-3.5a2 2 0 0 1 -2 -2v-3.5a2 2 0 0 1 2 -2z" />
      <Path d="M15.5 15.5h3.5v3.5h-3.5z" />
      <Path d="M17.25 16.5v2" />
    </SvgSymbolFrame>
  );
}
