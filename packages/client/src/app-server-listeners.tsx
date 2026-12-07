import { useGlobalSearchParams, usePathname } from 'expo-router';
import { type JSX, useContext, useEffect, useEffectEvent } from 'react';
import {
  AppleHandoffListener,
  AppleHandoffWithoutServer,
  DesktopNavigationListener,
} from './features/app-navigation';
import {
  notificationSessionAt,
  useDeviceNotifications,
  usePushRegistration,
  useNotificationForeground,
  useNotifications,
} from './features/notifications';
import { ServerConnectionsContext, useShowsServer } from './features/servers';
import {
  type Navigate,
  useNavigate,
} from './lib/product/navigation/navigation';
import { useServerScope } from './lib/product/server-scope';
import { ServerScope } from './server-scope';

export function AppServerListeners(): JSX.Element | null {
  const connections = useContext(ServerConnectionsContext);

  const foreground = useNotificationForeground();

  const signalForeground = useEffectEvent(() => {
    for (const { connection } of connections.values()) {
      connection.foreground();
    }
  });

  useEffect(() => {
    if (foreground) signalForeground();
  }, [foreground]);

  // The App draws only once its kept Servers are read, so showing none means it holds none to open anything on.
  const showsServer = useShowsServer();

  if (connections.size > 0)
    return <ConnectedListeners foreground={foreground} />;

  // A held Server whose Connection is not open yet keeps a continued place waiting for it.
  return showsServer ? null : <AppleHandoffWithoutServer />;
}

function ConnectedListeners({
  foreground,
}: {
  foreground: boolean;
}): JSX.Element {
  const connections = useContext(ServerConnectionsContext);
  const pathname = usePathname();
  const { server } = useGlobalSearchParams<{ server?: string }>();
  const { id: shownServerId } = useServerScope();
  const navigate = useNavigate();

  return (
    <>
      <DesktopNavigationListener />
      <AppleHandoffListener />
      {Array.from(connections.keys(), (serverId) => (
        <ServerScope key={serverId} serverId={serverId}>
          <Notifications
            sessionId={
              foreground
                ? notificationSessionAt(pathname, {
                    shownServerId: server ?? shownServerId,
                    listenerServerId: serverId,
                  })
                : null
            }
            navigate={navigate}
          />
        </ServerScope>
      ))}
    </>
  );
}

function Notifications({
  sessionId,
  navigate,
}: {
  sessionId: string | null;
  navigate: Navigate;
}): null {
  const device = useDeviceNotifications();
  usePushRegistration();
  useNotifications(sessionId, navigate, device?.delivery.kind === 'desktop');

  return null;
}
