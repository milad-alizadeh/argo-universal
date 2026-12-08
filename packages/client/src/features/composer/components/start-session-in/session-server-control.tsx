import { FieldPicker } from '@repo/kit/primitives/fields/field-picker';
import type * as React from 'react';
import { View } from 'react-native';
import { ServerConnection, useShowsConnection } from './server-connection';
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
 * On a phone the pill fills the row, as the Project and checkout below it do, and carries the chosen Server's
 * connection dot after its name; wide, the dot stands before the pill in the same row.
 */
function ServerPicker({ props, wide }: StartSessionLayout): React.JSX.Element {
  const connection = useShowsConnection(props.serverConnected);
  const showsDot = !wide && connection;

  return (
    <FieldPicker
      trigger="pill"
      presentation="page"
      searchable
      title="Server"
      leading="computer"
      fill={!wide}
      trailing={
        showsDot ? (
          <ServerConnection connected={props.serverConnected} />
        ) : undefined
      }
      disabled={props.disabled}
      value={props.serverId}
      options={props.servers.map((server) => ({ ...server, icon: 'computer' }))}
      onValueChange={(id) => {
        if (id !== props.serverId) props.onServerChange(id);
      }}
    />
  );
}
