import { FieldPicker } from '@repo/kit/primitives/fields/field-picker';
import type * as React from 'react';
import { View } from 'react-native';
import type { StartSessionLayout } from './start-session-types';

// Only where the App holds another Server: the Session runs on the Server chosen, with its own Projects and Agents.
export function SessionServerControl(
  layout: StartSessionLayout,
): React.JSX.Element | false {
  if (layout.props.servers.length < 2) return false;

  const control = <ServerPicker {...layout} />;

  return layout.wide ? control : <View className="px-4">{control}</View>;
}

function ServerPicker({ props }: StartSessionLayout): React.JSX.Element {
  return (
    <FieldPicker
      trigger="pill"
      presentation="page"
      searchable
      title="Server"
      leading="computer"
      disabled={props.disabled}
      value={props.serverId}
      options={props.servers.map((server) => ({ ...server, icon: 'computer' }))}
      onValueChange={(id) => {
        if (id !== props.serverId) props.onServerChange(id);
      }}
    />
  );
}
