import type { AppleHandoffUserInfo } from '@repo/contracts';
import { type JSX, useEffect, useEffectEvent } from 'react';
import { useOpenAppleHandoffPlace } from './use-open-screen-link';

type AppleHandoffBridge = NonNullable<Window['argo']>['appleHandoff'];

// Only the Mac's desktop App receives Apple Handoff; a browser page, and the web e2e harness, has no bridge for it.
const bridge = (): AppleHandoffBridge => globalThis.window?.argo?.appleHandoff;

export function AppleHandoffListener(): JSX.Element | null {
  return bridge() ? <ContinuedPlaces /> : null;
}

function ContinuedPlaces(): null {
  const open = useOpenAppleHandoffPlace();

  const openContinued = useEffectEvent((userInfo: AppleHandoffUserInfo) => {
    globalThis.window?.argo?.window.show();
    void open(userInfo);
  });

  useEffect(() => bridge()?.onContinue((info) => openContinued(info)), []);

  return null;
}
