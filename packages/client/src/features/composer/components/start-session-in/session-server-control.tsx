import { FieldPicker } from '@repo/kit/primitives/fields/field-picker';
import type * as React from 'react';
import { ServerMark, ServerStatusDot } from '#features/servers';
import { startServerState, useShowsConnection } from './server-connection';
import { StartSessionRow } from './start-session-row';
import type { StartSessionLayout } from './start-session-types';

// Only where the App holds another Server: the Session runs on the Server chosen, with its own Projects and Agents.
export function SessionServerControl(
  layout: StartSessionLayout,
): React.JSX.Element | false {
  if (layout.props.servers.length < 2) return false;

  return <ServerChoice {...layout} />;
}

/*
 * The chosen Server's dot leads its glyph, as its Sessions tab does. Wide, the dot sits in the pill; on a phone it
 * hangs in the row's gutter, so the glyph stays in the column the Project's and checkout's glyphs start in.
 */
function ServerChoice(layout: StartSessionLayout): React.JSX.Element {
  const { props, wide } = layout;
  const showsDot = useShowsConnection(props.serverConnected);
  const state = startServerState(props.serverConnected);

  if (wide)
    return (
      <ServerPicker
        {...layout}
        leadingMark={showsDot ? <ServerMark state={state} /> : undefined}
      />
    );

  return (
    <StartSessionRow
      mark={showsDot ? <ServerStatusDot state={state} /> : undefined}
    >
      <ServerPicker {...layout} />
    </StartSessionRow>
  );
}

function ServerPicker({
  props,
  leadingMark,
}: StartSessionLayout & {
  leadingMark?: React.ReactElement;
}): React.JSX.Element {
  return (
    <FieldPicker
      trigger="pill"
      presentation="page"
      searchable
      title="Server"
      leading="computer"
      leadingMark={leadingMark}
      bare
      disabled={props.disabled}
      value={props.serverId}
      options={props.servers.map((server) => ({ ...server, icon: 'computer' }))}
      onValueChange={(id) => {
        if (id !== props.serverId) props.onServerChange(id);
      }}
    />
  );
}
