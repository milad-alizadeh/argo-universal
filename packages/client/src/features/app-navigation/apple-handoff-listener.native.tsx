import { appleHandoffActivityType } from '@repo/contracts/product-identity';
import { type JSX, useEffect } from 'react';
import { appleHandoffNative } from './apple-handoff-native';
import { receiveContinuedPlaces } from './apple-handoff-receiving';
import { refuseContinuedPlace } from './open-outcome';
import { useContinuedPlaces } from './use-continued-places';
import { useOfferedPlace } from './use-offered-place';
import { showRefusal } from './use-open-screen-link';

type Native = NonNullable<typeof appleHandoffNative>;

// Android has no Apple Handoff.
export function AppleHandoffListener(): JSX.Element | null {
  return appleHandoffNative ? (
    <AppleHandoff native={appleHandoffNative} />
  ) : null;
}

function AppleHandoff({ native }: { native: Native }): null {
  useOfferedPlace(
    (place) => void native.offer(appleHandoffActivityType, place),
  );
  useContinuedPlaces((open) => receiveContinuedPlaces(native, open));

  return null;
}

// With no Server there is nothing to offer, and a continued place is refused as it arrives (ADR-0076).
export function AppleHandoffWithoutServer(): null {
  useEffect(
    () =>
      appleHandoffNative
        ? receiveContinuedPlaces(
            appleHandoffNative,
            (userInfo) => void refuseContinuedPlace(userInfo, showRefusal),
          )
        : undefined,
    [],
  );

  return null;
}
