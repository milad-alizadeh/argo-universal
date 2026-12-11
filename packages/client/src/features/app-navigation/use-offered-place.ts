import type { AppleHandoffPlace } from '@repo/contracts';
import { useUnstableGlobalHref } from 'expo-router';
import { useEffect, useState } from 'react';
import { useServerIdOf } from '#features/servers';
import { useServerScope } from '#lib/product/server-scope';
import { appleHandoffOffering } from './apple-handoff-offering';

/*
 * Offers the shown place to the person's other Apple Devices, and follows them as they move (ADR-0076). Mount it
 * only while the App holds a Server: unmounting offers nothing. `offer` is read once.
 */
export function useOfferedPlace(
  offer: (place: AppleHandoffPlace | null) => void,
): void {
  const href = useUnstableGlobalHref();
  const { id: serverHandle } = useServerScope();
  const serverIdOf = useServerIdOf();
  const [offering] = useState(() => appleHandoffOffering(offer));

  useEffect(() => {
    offering.show({ href, serverHandle, serverIdOf });
  }, [offering, href, serverHandle, serverIdOf]);

  useEffect(() => offering.withdraw, [offering]);
}
