import type { JSX } from 'react';
import { useContinuedPlaces } from './use-continued-places';
import { useOfferedPlace } from './use-offered-place';

type AppleHandoffBridge = NonNullable<
  NonNullable<Window['argo']>['appleHandoff']
>;

// Only the Mac's desktop App has Apple Handoff; a browser page, and the web e2e harness, has no bridge for it.
const bridge = (): AppleHandoffBridge | undefined =>
  globalThis.window?.argo?.appleHandoff;

export function AppleHandoffListener(): JSX.Element | null {
  const appleHandoff = bridge();

  return appleHandoff ? <AppleHandoff appleHandoff={appleHandoff} /> : null;
}

function AppleHandoff({
  appleHandoff,
}: {
  appleHandoff: AppleHandoffBridge;
}): null {
  useOfferedPlace((place) => appleHandoff.offer(place));
  useContinuedPlaces(
    (open) => appleHandoff.onContinue(open),
    () => globalThis.window?.argo?.window.show(),
  );

  return null;
}

// The desktop App and the web App always hold the Server on their own Device.
export function AppleHandoffWithoutServer(): null {
  return null;
}
