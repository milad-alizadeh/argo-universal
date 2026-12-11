import { FieldPicker } from '@repo/kit/primitives/fields/field-picker';
import type * as React from 'react';
import { ServerMark, ServerStatusDot } from '#features/servers';
import { startServerState, useShowsConnection } from './server-connection';
import { SessionPillMenu } from './session-pill-menu';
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
      <ServerMenu {...layout} />
    </StartSessionRow>
  );
}

// A desktop window: the searchable picker's popover, anchored to the pill (ADR-0042).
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
