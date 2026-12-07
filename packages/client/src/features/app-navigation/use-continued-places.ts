import type { AppleHandoffUserInfo } from '@repo/contracts';
import { useEffect, useEffectEvent } from 'react';
import { useOpenAppleHandoffPlace } from './use-open-screen-link';

type Subscribe = (
  open: (userInfo: AppleHandoffUserInfo) => void,
) => (() => void) | undefined;

// Opens each place this App is continued with; `subscribe` is read once, and `before` runs ahead of each.
export function useContinuedPlaces(
  subscribe: Subscribe,
  before?: () => void,
): void {
  const open = useOpenAppleHandoffPlace();

  const openContinued = useEffectEvent((userInfo: AppleHandoffUserInfo) => {
    before?.();
    void open(userInfo);
  });

  const listen = useEffectEvent(() =>
    subscribe((userInfo) => openContinued(userInfo)),
  );

  useEffect(() => listen(), []);
}
