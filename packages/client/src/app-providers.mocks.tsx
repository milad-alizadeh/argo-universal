import { useQuery, useQueryClient } from '@tanstack/react-query';
import type * as React from 'react';
import { StrictMode, useEffect, useState, useSyncExternalStore } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AppProviders } from './app-providers';
import { useFollowUpDismissal } from './features/composer';
import {
  isPaired,
  openConnection,
  type OpenConnection,
  type ServerEndpoint,
} from './features/connection';
import { useTRPC, useTRPCClient } from './features/connection/api/trpc/context';
import { DesktopConversationProvider } from './features/conversation';
import { useAppServers } from './features/servers';
import { ownServerId, useServerScope } from './lib/product/server-scope';
import {
  currentReport,
  ownComputerName,
  pairedComputerName,
  recordScreenAnswer,
  recordScreenCache,
  recordScreenState,
  recordScreenSubscription,
  subscribe,
} from './websocket-report.mocks';

// A paired Server is reached inside an encrypted channel, which a story has no network for; it is opened over the mock socket instead, since what these stories show is how many Connections the App holds.
export function openOverMockSocket(endpoint: ServerEndpoint): OpenConnection {
  const open = openConnection(
    isPaired(endpoint)
      ? { url: `ws://${endpoint.host}:${endpoint.port}` }
      : endpoint,
  );

  return isPaired(endpoint)
    ? { ...open, fetch: async () => new Response() }
    : open;
}

export interface ConnectionMockProps {
  strictMode?: boolean;
  readServerAnswer?: boolean;
}

// Shows AppProviders' Connections over WebSocketMock; it starts unmounted, so StrictMode's double effects reach AppProviders.
export function ConnectionMock({
  strictMode,
  readServerAnswer,
}: ConnectionMockProps): React.JSX.Element {
  const controls = useConnectionControls();

  return (
    <View>
      <ControlButtonsMock {...controls} />
      <ProvidersMock
        {...controls}
        strictMode={strictMode}
        readServerAnswer={readServerAnswer}
      />
      <ConnectionReportMock />
      <OpenedOnMock />
    </View>
  );
}

interface ConnectionControls {
  mounted: boolean;
  serverUrl: string;
  toggleMount: () => void;
  switchServer: () => void;
}

function useConnectionControls(): ConnectionControls {
  const [mounted, setMounted] = useState(false);
  const [serverUrl, setServerUrl] = useState('ws://127.0.0.1:7337');

  return {
    mounted,
    serverUrl,
    toggleMount: () => setMounted(!mounted),
    switchServer: () => setServerUrl('ws://127.0.0.1:7338'),
  };
}

function ControlButtonsMock(controls: ConnectionControls): React.JSX.Element {
  return (
    <>
      <ButtonMock
        label={controls.mounted ? 'Unmount' : 'Mount'}
        onPress={controls.toggleMount}
      />
      <ButtonMock label="Switch Server" onPress={controls.switchServer} />
    </>
  );
}

function ButtonMock(props: {
  label: string;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable role="button" onPress={props.onPress}>
      <Text>{props.label}</Text>
    </Pressable>
  );
}

type ProvidersMockProps = ConnectionMockProps &
  Pick<ConnectionControls, 'mounted' | 'serverUrl'>;

function ProvidersMock(props: ProvidersMockProps): React.JSX.Element | null {
  const providers = props.mounted ? (
    <AppProviders serverUrl={props.serverUrl} openServer={openOverMockSocket}>
      <LookAtKeptServerMock />
      <ScreenMock />
      {props.readServerAnswer && <ScreenAnswerMock />}
      <ScreenServerMock />
    </AppProviders>
  ) : null;

  return props.strictMode === true ? (
    <StrictMode>{providers}</StrictMode>
  ) : (
    providers
  );
}

// The Server whose screens are mounted now, as a page that a navigation opens would read it.
let mountedScreensServer: string | undefined;

// Where the page opened, kept outside AppProviders, whose screens a Server switch remounts.
let openedOn: string | undefined;

const openedListeners = new Set<() => void>();

const subscribeOpened = (listener: () => void): (() => void) => {
  openedListeners.add(listener);

  return () => openedListeners.delete(listener);
};

const recordOpened = (): void => {
  openedOn = mountedScreensServer;

  for (const listener of openedListeners) listener();
};

function OpenedOnMock(): React.JSX.Element | null {
  const server = useSyncExternalStore(subscribeOpened, () => openedOn);

  return server === undefined ? null : <Text>{`Opened on: ${server}`}</Text>;
}

function ScreenServerMock(): null {
  const { id } = useServerScope();

  useEffect(() => {
    mountedScreensServer = id;
    openedOn = undefined;
  }, [id]);

  return null;
}

/*
 * Looks at the Server this Device paired with, as the Servers page does, and opens a page there as a Session row
 * does: the page must open on that Server's screens, not on the ones the switch is replacing.
 */
function LookAtKeptServerMock(): React.JSX.Element {
  const { look, servers } = useAppServers();

  return (
    <>
      {servers
        .filter((server) => !server.serverDevice)
        .map(({ id, name }) => (
          <View key={id}>
            <ButtonMock label={`Look at ${name}`} onPress={() => look(id)} />
            <ButtonMock
              label={`Open a page on ${name}`}
              onPress={() =>
                look(id, {
                  keepPage: true,
                  open: recordOpened,
                })
              }
            />
          </View>
        ))}
    </>
  );
}

function ConnectionReportMock(): React.JSX.Element {
  const current = useSyncExternalStore(subscribe, currentReport);

  return (
    <>
      <Text>{`Server: ${current.serverUrl}`}</Text>
      <Text>{`Open Connections: ${current.open}`}</Text>
      <Text>{`Closed Connections: ${current.closed}`}</Text>
      <Text>{`Screen subscriptions: ${current.screenSubscriptions}`}</Text>
      <Text>
        {`Connection states the screens saw: ${current.statesScreensSaw.join(', ')}`}
      </Text>
      <Text>{`Caches the screens saw: ${current.cachesScreensSaw}`}</Text>
      <Text>{`Answers the screens saw: ${current.answersScreensSaw.join(', ')}`}</Text>
    </>
  );
}

function ScreenAnswerMock(): React.JSX.Element | null {
  const trpc = useTRPC();
  const { id } = useServerScope();

  const { data } = useQuery({
    queryKey: trpc.system.info.queryKey(),
    queryFn: async () =>
      id === ownServerId ? ownComputerName : pairedComputerName,
  });

  useEffect(() => {
    if (data) recordScreenAnswer(id, data);
  }, [id, data]);

  return data ? <Text>{`Answer: ${data}`}</Text> : null;
}

// Stands in for a screen: subscribes over the Connection from context and records its states; a closed one reads idle.
function ScreenMock(): null {
  const client = useTRPCClient();
  const cache = useQueryClient();

  useEffect(() => recordScreenCache(cache), [cache]);
  useEffect(() => {
    recordScreenSubscription();

    const subscription = client.system.clock.subscribe(undefined, {
      onConnectionStateChange: ({ state }) => {
        recordScreenState(state);
      },
    });

    return (): void => subscription.unsubscribe();
  }, [client]);

  return null;
}

// A Device that holds no Server, as a clean install of the phone App is: the call's host is drawn over screens that have no Connection.
export function NoServerMock(): React.JSX.Element {
  return (
    <AppProviders>
      <DesktopConversationProvider desktop>
        <Text>Pairing</Text>
      </DesktopConversationProvider>
    </AppProviders>
  );
}

export function FollowUpDismissalMock({
  observeOther,
}: {
  observeOther?: boolean;
}): React.JSX.Element {
  return (
    <AppProviders
      serverUrl="ws://127.0.0.1:7337"
      openServer={openOverMockSocket}
    >
      <DismissalOnServer />
      {observeOther ? <OtherSessionDismissal /> : null}
    </AppProviders>
  );
}

function DismissalOnServer(): React.JSX.Element {
  const { look, lookingAt, servers } = useAppServers();
  const [session, setSession] = useState(0);
  const dismissal = useFollowUpDismissal(`session-${session}`);
  const turn = 'matching-turn';

  return (
    <>
      <Text>{`Looking at: ${lookingAt}`}</Text>
      <Text>{dismissal.turnId === turn ? 'Dismissed' : 'Offered'}</Text>
      <ButtonMock
        label="Visit next Session"
        onPress={() => setSession(session + 1)}
      />
      <ButtonMock
        label="Return to first Session"
        onPress={() => setSession(0)}
      />
      <ButtonMock
        label="Dismiss the suggestion"
        onPress={() => dismissal.dismiss(turn)}
      />
      {servers.map(({ id }) => (
        <ButtonMock
          key={id}
          label={`Switch to ${id}`}
          onPress={() => look(id)}
        />
      ))}
    </>
  );
}

function OtherSessionDismissal(): React.JSX.Element {
  const dismissal = useFollowUpDismissal('other-session');

  return (
    <Text>{dismissal.turnId ?? 'Other Session offers its suggestion'}</Text>
  );
}
