import type * as React from 'react';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { AppProviders } from './app-providers';
import { openOverMockSocket } from './app-providers.mocks';
import { useAppServers } from './features/servers';
import { useSessionPanels } from './features/sessions';

export function RetainedSessionPanelsMock(): React.JSX.Element {
  return (
    <AppProviders
      serverUrl="ws://127.0.0.1:7337"
      openServer={openOverMockSocket}
    >
      <SessionPanelsOnServer />
    </AppProviders>
  );
}

function SessionPanelsOnServer(): React.JSX.Element {
  const { look, lookingAt, servers } = useAppServers();
  const [sessionId, showSession] = useState('matching-session');
  const panels = useSessionPanels(['plugin-card'], sessionId);

  return (
    <>
      <Text>{`Looking at: ${lookingAt}`}</Text>
      <Text>
        {panels.state.shown ? 'Plugin tab is open' : 'Plugin tab is closed'}
      </Text>
      <ButtonMock
        label="Open Plugin tab"
        onPress={() => panels.select('plugin-card')}
      />
      <ButtonMock
        label="Visit another Session"
        onPress={() => showSession('other-session')}
      />
      <ButtonMock
        label="Revisit first Session"
        onPress={() => showSession('matching-session')}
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

function ButtonMock({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable role="button" onPress={onPress}>
      <Text>{label}</Text>
    </Pressable>
  );
}
