import type * as React from 'react';
import { ProseFade } from './prose-fade';
import type { ProseLineProps } from './prose-line';
import { useArrivingMarks } from './use-arriving-marks';

interface ProseProps extends Pick<ProseLineProps, 'tokens' | 'headingLevel'> {
  streaming: boolean;
}

export function Prose({ streaming, ...line }: ProseProps): React.JSX.Element {
  const arriving = useArrivingMarks(line.tokens, streaming);

  return <ProseFade {...line} arriving={arriving} />;
}
