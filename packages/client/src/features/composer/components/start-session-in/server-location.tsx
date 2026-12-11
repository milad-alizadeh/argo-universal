import { Icon, IconSizeContext } from '@repo/kit/primitives/content/icon';
import { Text } from '@repo/kit/primitives/content/text';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { View } from 'react-native';
import { ServerMark, ServerStatusDot } from '#features/servers';
import { useContentWide } from '#lib/product/content-layout';
import { useServerPaired } from '#lib/product/server-scope';
import { startServerState, useShowsConnection } from './server-connection';
import { StartSessionRow } from './start-session-row';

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
  return props.wide ? (
    <WideServerLine {...props} />
  ) : (
    <PhoneServerLine {...props} />
  );
}

function WideServerLine(props: ServerLayout): React.JSX.Element {
  return (
    <View className="h-7 shrink-0 flex-row items-center">
      <View className="min-w-0 shrink flex-row items-center gap-1.5 px-1.5">
        <WideServerLead {...props} />
        <ServerReconnecting connected={props.connected} className="pl-1" />
      </View>
    </View>
  );
}

/*
 * The dot always leads: before the computer glyph and name, or alone before Reconnecting where no name is shown.
 * Reconnecting says the state in words, so the dot beside it stays unspoken, as a Sessions tab's does.
 */
function WideServerLead(props: ServerLayout): React.JSX.Element | null {
  const state = startServerState(props.connected);

  if (namesServer(props))
    return (
      <>
        <ServerMark state={state} spoken={props.connected} iconTone="muted" />
        <ServerNameText {...props} />
      </>
    );

  return props.showsDot ? (
    <ServerStatusDot state={state} spoken={props.connected} />
  ) : null;
}

/*
 * On a phone the line stacks with the Project and checkout choices: the dot hangs in the rows' gutter, and the glyph,
 * name and Reconnecting start in the column the choices' glyphs do, at a choice's touch height.
 */
function PhoneServerLine(props: ServerLayout): React.JSX.Element {
  const dot = props.showsDot ? (
    <ServerStatusDot
      state={startServerState(props.connected)}
      spoken={props.connected}
    />
  ) : undefined;

  return (
    <StartSessionRow mark={dot}>
      <View className="min-h-11 android:min-h-12 min-w-0 shrink flex-row items-center gap-1.5 border border-transparent px-2.5">
        {namesServer(props) && (
          <IconSizeContext value={{ size: 'sm', fixed: true }}>
            <Icon name="computer" />
            <ServerNameText {...props} />
          </IconSizeContext>
        )}
        <ServerReconnecting connected={props.connected} />
      </View>
    </StartSessionRow>
  );
}

// On a phone the name reads at the choices' size; wide, it keeps the row's body size.
function ServerNameText(props: ServerLayout): React.JSX.Element {
  return (
    <Text
      numberOfLines={1}
      role={props.wide ? 'body' : 'control'}
      className="min-w-0 shrink"
    >
      {props.name}
    </Text>
  );
}

// Wide, the words keep clear of the dot beside them; on a phone the dot is in the gutter, so they start in the column.
function ServerReconnecting({
  connected,
  className,
}: Pick<ServerLocationProps, 'connected'> & {
  className?: string;
}): React.JSX.Element | null {
  return connected ? null : (
    <Text role="secondary" className={cn('text-warning', className)}>
      Reconnecting…
    </Text>
  );
}
