import { FieldPicker } from '@repo/kit/primitives/fields/field-picker';
import type * as React from 'react';
import { View } from 'react-native';
import { ServerMark } from '#features/servers';
import { startServerState, useShowsConnection } from './server-connection';
import type { StartSessionLayout } from './start-session-types';

// Only where the App holds another Server: the Session runs on the Server chosen, with its own Projects and Agents.
export function SessionServerControl(
  layout: StartSessionLayout,
): React.JSX.Element | false {
  if (layout.props.servers.length < 2) return false;

  const control = <ServerPicker {...layout} />;

  return layout.wide ? control : <View className="px-4">{control}</View>;
}

/*
 * The pill leads with the chosen Server's dot and glyph, as its Sessions tab does. On a phone it fills the row, as the
 * Project and checkout below it do.
 */
function ServerPicker({ props, wide }: StartSessionLayout): React.JSX.Element {
  const showsDot = useShowsConnection(props.serverConnected);

  return (
    <FieldPicker
      trigger="pill"
      presentation="page"
      searchable
      title="Server"
      leading="computer"
      leadingMark={
        showsDot ? (
          <ServerMark state={startServerState(props.serverConnected)} />
        ) : undefined
      }
      fill={!wide}
      disabled={props.disabled}
      value={props.serverId}
      options={props.servers.map((server) => ({ ...server, icon: 'computer' }))}
      onValueChange={(id) => {
        if (id !== props.serverId) props.onServerChange(id);
      }}
    />
  );
}
