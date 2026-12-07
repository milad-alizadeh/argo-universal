import { appleHandoffActivityType } from '@repo/contracts/product-identity';
import { useUnstableGlobalHref } from 'expo-router';
import { type JSX, useEffect, useRef } from 'react';
import { useServerIdOf } from '#features/servers';
import { useServerScope } from '#lib/product/server-scope';
import { appleHandoffNative } from './apple-handoff-native';
import {
  type AppleHandoffPlace,
  appleHandoffPlace,
} from './apple-handoff-place';

type Offer = NonNullable<typeof appleHandoffNative>['offer'];

// Android has no Apple Handoff.
export function AppleHandoffListener(): JSX.Element | null {
  return appleHandoffNative ? (
    <OfferedPlace offer={appleHandoffNative.offer} />
  ) : null;
}

const samePlace = (
  one: AppleHandoffPlace | undefined,
  other: AppleHandoffPlace | undefined,
): boolean => one?.serverId === other?.serverId && one?.path === other?.path;

// Offers the shown place to the person's other Apple Devices, and follows them as they move (ADR-0076).
function OfferedPlace({ offer }: { offer: Offer }): null {
  const href = useUnstableGlobalHref();
  const { id: serverHandle } = useServerScope();
  const serverIdOf = useServerIdOf();
  const offered = useRef<{ place?: AppleHandoffPlace }>({});

  useEffect(() => {
    const place = appleHandoffPlace({
      href,
      serverHandle,
      serverIdOf,
      previous: offered.current.place,
    });

    if (samePlace(place, offered.current.place)) return;

    offered.current = { place };
    void offer(appleHandoffActivityType, place ?? null);
  }, [href, serverHandle, serverIdOf, offer]);

  // Mounted only while the App holds a Server, so unmounting means there is nothing to offer.
  useEffect(
    () => (): void => {
      offered.current = {};
      void offer(appleHandoffActivityType, null);
    },
    [offer],
  );

  return null;
}
