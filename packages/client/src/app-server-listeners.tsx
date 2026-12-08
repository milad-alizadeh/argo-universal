import { useGlobalSearchParams, usePathname } from 'expo-router';
import { type JSX, useContext, useEffect, useEffectEvent } from 'react';
import { Platform } from 'react-native';
import { DesktopNavigationListener } from './features/app-navigation';
import {
  notificationSessionAt,
  useDeviceNotifications,
  usePushRegistration,
  useNotificationForeground,
  useNotifications,
} from './features/notifications';
import { ServerConnectionsContext } from './features/servers';
import {
  type Navigate,
  useNavigate,
} from './lib/product/navigation/navigation';
import { useServerScope } from './lib/product/server-scope';
import { ServerScope } from './server-scope';

export function AppServerListeners(): JSX.Element | null {
  const connections = useContext(ServerConnectionsContext);

  const foreground = useNotificationForeground();

  // A phone's WebSocket closes while the App is suspended; the Connection takes that loss as no loss to show. A desktop window out of focus keeps its WebSocket, so only phones say they went to the background.
  const signalForeground = useEffectEvent((active: boolean) => {
    for (const { connection } of connections.values()) {
      if (active) connection.foreground();
      else if (Platform.OS !== 'web') connection.background();
    }
  });

  useEffect(() => {
    signalForeground(foreground);
  }, [foreground]);

  return connections.size > 0 ? (
    <ConnectedListeners foreground={foreground} />
  ) : null;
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
