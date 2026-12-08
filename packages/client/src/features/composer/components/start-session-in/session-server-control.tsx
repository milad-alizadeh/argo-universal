import { FieldPicker } from '@repo/kit/primitives/fields/field-picker';
import type * as React from 'react';
import { View } from 'react-native';
import { SessionPillMenu } from './session-pill-menu';
import type { StartSessionLayout } from './start-session-types';

// Only where the App holds another Server: the Session runs on the Server chosen, with its own Projects and Agents.
export function SessionServerControl(
  layout: StartSessionLayout,
): React.JSX.Element | false {
  if (layout.props.servers.length < 2) return false;

  if (layout.wide) return <ServerPicker {...layout} />;

  return (
    <View className="px-4">
      <ServerMenu {...layout} />
    </View>
  );
}

// A desktop window: the searchable picker's popover, anchored to the pill (ADR-0042).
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
      options={serverOptions(props)}
      onValueChange={(id) => changeServer(id, props)}
    />
  );
}

// A phone: the pill's own dropdown menu (ADR-0042, proposed amendment 2026-12-08).
function ServerMenu({ props }: StartSessionLayout): React.JSX.Element {
  return (
    <SessionPillMenu
      title="Server"
      leading="computer"
      disabled={props.disabled}
      value={props.serverId}
      options={serverOptions(props)}
      onValueChange={(id) => changeServer(id, props)}
    />
  );
}

function serverOptions(
  props: StartSessionLayout['props'],
): { value: string; label: string; icon: 'computer' }[] {
  return props.servers.map((server) => ({ ...server, icon: 'computer' }));
}

function changeServer(id: string, props: StartSessionLayout['props']): void {
  if (id !== props.serverId) props.onServerChange(id);
}
