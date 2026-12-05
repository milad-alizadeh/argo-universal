import { useGlobalSearchParams, usePathname } from 'expo-router';
import { type JSX, useContext, useEffect, useEffectEvent } from 'react';
import { DesktopNavigationListener } from './features/app-navigation';
import {
  notificationSessionAt,
  type PhoneNotificationPresenter,
  useNotificationForeground,
  useServerAttention,
  useNotifications,
} from './features/notifications';
import { ServerConnectionsContext } from './features/servers';
import {
  type Navigate,
  useNavigate,
} from './lib/product/navigation/navigation';
import { ownServerId, useServerScope } from './lib/product/server-scope';
import { ServerScope } from './server-scope';

type NotificationProps = { presentOnPhone?: PhoneNotificationPresenter };

export function AppServerListeners(
  props: NotificationProps,
): JSX.Element | null {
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

  return (
    <>
      <DesktopSessionBadge />
      {connections.size > 0 && (
        <ConnectedListeners foreground={foreground} {...props} />
      )}
    </>
  );
}

function DesktopSessionBadge(): null {
  const counts = useServerAttention();
  let pairedAttention = 0;

  for (const [id, count] of counts) {
    if (id !== ownServerId) pairedAttention += count.attention;
  }

  useEffect(() => {
    globalThis.window?.argo?.setPairedSessionBadge?.(pairedAttention);
  }, [pairedAttention]);

  return null;
}

function ConnectedListeners({
  foreground,
  presentOnPhone,
}: NotificationProps & {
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
            presentOnPhone={presentOnPhone}
          />
        </ServerScope>
      ))}
    </>
  );
}

function Notifications({
  sessionId,
  navigate,
  presentOnPhone,
}: NotificationProps & {
  sessionId: string | null;
  navigate: Navigate;
}): null {
  useNotifications(sessionId, navigate, presentOnPhone);

  return null;
}
