import { appleHandoffActivityType } from '@repo/contracts/product-identity';
import type { JSX } from 'react';
import { appleHandoffNative } from './apple-handoff-native';
import { receiveContinuedPlaces } from './apple-handoff-receiving';
import { useContinuedPlaces } from './use-continued-places';
import { useOfferedPlace } from './use-offered-place';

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
