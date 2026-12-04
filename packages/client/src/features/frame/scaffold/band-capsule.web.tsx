import type { ReactElement } from 'react';
import { type BandCapsuleProps, CapsulePlace } from './capsule-place';

export type { BandCapsuleProps } from './capsule-place';

// The Frame draws the web capsule material; the band keeps its footprint.
export function BandCapsule(props: BandCapsuleProps): ReactElement {
  return <CapsulePlace {...props} />;
}
