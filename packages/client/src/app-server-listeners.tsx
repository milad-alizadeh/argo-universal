import { useGlobalSearchParams, usePathname } from 'expo-router';
import { type JSX, useContext, useEffect, useEffectEvent } from 'react';
import { Platform } from 'react-native';
import { DesktopNavigationListener } from './features/app-navigation';
import { signalAppForeground } from './features/connection';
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

  const signalForeground = useEffectEvent((active: boolean) => {
    signalAppForeground(
      Array.from(connections.values(), ({ connection }) => connection),
      active,
      Platform.OS,
    );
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
