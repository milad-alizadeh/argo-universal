import { appleHandoffActivityType } from '@repo/contracts/product-identity';
import { useUnstableGlobalHref } from 'expo-router';
import { type JSX, useEffect, useState } from 'react';
import { useServerIdOf } from '#features/servers';
import { useServerScope } from '#lib/product/server-scope';
import { appleHandoffNative } from './apple-handoff-native';
import { appleHandoffOffering } from './apple-handoff-offering';

type Offer = NonNullable<typeof appleHandoffNative>['offer'];

// Android has no Apple Handoff.
export function AppleHandoffListener(): JSX.Element | null {
  return appleHandoffNative ? (
    <OfferedPlace offer={appleHandoffNative.offer} />
  ) : null;
}

// Offers the shown place to the person's other Apple Devices, and follows them as they move (ADR-0076).
function OfferedPlace({ offer }: { offer: Offer }): null {
  const href = useUnstableGlobalHref();
  const { id: serverHandle } = useServerScope();
  const serverIdOf = useServerIdOf();

  const [offering] = useState(() =>
    appleHandoffOffering(
      (place) => void offer(appleHandoffActivityType, place),
    ),
  );

  useEffect(() => {
    offering.show({ href, serverHandle, serverIdOf });
  }, [offering, href, serverHandle, serverIdOf]);

  // Mounted only while the App holds a Server, so unmounting means there is nothing to offer.
  useEffect(() => offering.withdraw, [offering]);

  return null;
}
