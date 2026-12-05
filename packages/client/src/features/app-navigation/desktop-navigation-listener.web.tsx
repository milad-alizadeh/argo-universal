import type { DesktopBridge } from '@repo/contracts';
import { useSubscription } from '@trpc/tanstack-react-query';
import { createElement, type JSX, useEffect } from 'react';
import { useResubscribeOnReconnect, useTRPC } from '#features/connection';
import { useServerScopeComponent } from '#features/servers';
import { type Navigate, useNavigate } from '#lib/product/navigation/navigation';
import { ownServerId } from '#lib/product/server-scope';
import {
  useOpenScreenLink,
  useOpenServerDestination,
} from './use-open-screen-link';

declare global {
  interface Window {
    argo?: DesktopBridge;
  }
}

// A browser page, and the web e2e harness, may set a partial `argo`; only the desktop App's preload listens for links.
const isDesktopApp = (
  bridge: DesktopBridge | undefined,
): bridge is DesktopBridge => typeof bridge?.links?.onOpen === 'function';

const desktopBridge = (): DesktopBridge | undefined => {
  const bridge = globalThis.window?.argo;

  return isDesktopApp(bridge) ? bridge : undefined;
};

// Only hear app.open from the Own Server.
export function DesktopNavigationListener(): JSX.Element | null {
  return desktopBridge() ? <DesktopLinks /> : null;
}

function DesktopLinks(): JSX.Element | null {
  const open = useOpenScreenLink();
  const navigate = useNavigate();
  const ServerScope = useServerScopeComponent();
  useBridgeLinks(open);

  return ServerScope
    ? createElement(
        ServerScope,
        { serverId: ownServerId },
        <OwnServerRequests navigate={navigate} />,
      )
    : null;
}

type Open = ReturnType<typeof useOpenScreenLink>;

const showWindow = (): void => desktopBridge()?.window.show();

function useBridgeLinks(open: Open): void {
  useEffect(
    () =>
      desktopBridge()?.links.onOpen((link) => {
        showWindow();
        void open(link);
      }),
    [open],
  );
}

function OwnServerRequests({ navigate }: { navigate: Navigate }): null {
  const trpc = useTRPC();
  const open = useOpenServerDestination(navigate);

  const subscription = useSubscription({
    ...trpc.navigation.requests.subscriptionOptions(),
    onData: (event) => {
      if (event.type !== 'open') return;

      showWindow();
      void open(event.destination);
    },
  });

  useResubscribeOnReconnect(subscription);

  return null;
}
