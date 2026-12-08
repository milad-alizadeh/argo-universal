import { IconSizeContext } from '@repo/kit/primitives/content/icon';
import { Text } from '@repo/kit/primitives/content/text';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { View } from 'react-native';
import { ServerMark, ServerStatusDot } from '#features/servers';
import { useContentWide } from '#lib/product/content-layout';
import { useServerPaired } from '#lib/product/server-scope';
import { startServerState, useShowsConnection } from './server-connection';

interface ServerLocationProps {
  name: string;
  connected: boolean;
  // One Server: the line names it. With several, the Server choice names it and carries its dot.
  showsName: boolean;
}

interface ServerLayout extends ServerLocationProps {
  wide: boolean;
  paired: boolean;
  showsDot: boolean;
}

export function ServerLocation(
  props: ServerLocationProps,
): React.JSX.Element | false {
  const wide = useContentWide();
  const paired = useServerPaired();
  const showsDot = useShowsConnection(props.connected) && props.showsName;
  const layout = { ...props, wide, paired, showsDot };

  return hasLine(layout) && <ServerDetails {...layout} />;
}

// Nothing to say: a line with no name, dot or Reconnecting would only push the choices down.
const hasLine = (layout: ServerLayout): boolean =>
  !layout.connected || namesServer(layout);

const namesServer = (layout: ServerLayout): boolean =>
  layout.paired && layout.showsName;

function ServerDetails(props: ServerLayout): React.JSX.Element {
  return (
    <View className={serverClassName(props.wide)}>
      <View className={contentClassName(props.wide)}>
        <ServerLead {...props} />
        <ServerReconnecting connected={props.connected} />
      </View>
    </View>
  );
}

/*
 * The dot always leads: before the computer glyph and name, or alone before Reconnecting where no name is shown.
 * Reconnecting says the state in words, so the dot beside it stays unspoken, as a Sessions tab's does.
 */
function ServerLead(props: ServerLayout): React.JSX.Element | null {
  const state = startServerState(props.connected);

  if (namesServer(props)) return <ServerName {...props} />;

  return props.showsDot ? (
    <ServerStatusDot state={state} spoken={props.connected} />
  ) : null;
}

// On a phone the name reads at the pills' size; wide, it keeps the row's body size.
function ServerName(props: ServerLayout): React.JSX.Element {
  return (
    <IconSizeContext
      value={props.wide ? undefined : { size: 'sm', fixed: true }}
    >
      <ServerMark
        state={startServerState(props.connected)}
        spoken={props.connected}
        iconTone="muted"
      />
      <Text
        numberOfLines={1}
        role={props.wide ? 'body' : 'control'}
        className="min-w-0 shrink"
      >
        {props.name}
      </Text>
    </IconSizeContext>
  );
}

/*
 * On a phone the line stacks with the Project and checkout pills, so it takes a pill's touch height and its dot and
 * words start where theirs do: the page's inset, then the pill's own padding and border.
 */
function serverClassName(wide: boolean): string {
  return cn(
    'flex-row items-center shrink-0',
    wide ? 'h-7' : 'min-h-11 android:min-h-12 px-4',
  );
}

function contentClassName(wide: boolean): string {
  return cn(
    'min-w-0 shrink flex-row items-center gap-1.5',
    wide ? 'px-1.5' : 'px-2.5 border border-transparent',
  );
}

function ServerReconnecting({
  connected,
}: Pick<ServerLocationProps, 'connected'>): React.JSX.Element | null {
  return connected ? null : (
    <Text role="secondary" className="pl-1 text-warning">
      Reconnecting…
    </Text>
  );
}
