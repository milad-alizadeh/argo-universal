import { Icon } from '@repo/kit/primitives/content/icon';
import { Text } from '@repo/kit/primitives/content/text';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { View } from 'react-native';
import { useContentWide } from '#lib/product/content-layout';
import { useServerPaired } from '#lib/product/server-scope';

interface ServerLocationProps {
  name: string;
  connected: boolean;
  showsName: boolean;
  // False where the Server choice carries the dot itself, as a phone's stacked Server pill does.
  showsDot: boolean;
}

interface ServerLayout extends ServerLocationProps {
  wide: boolean;
  paired: boolean;
}

export function ServerLocation(
  props: ServerLocationProps,
): React.JSX.Element | false {
  const wide = useContentWide();
  const paired = useServerPaired();
  const layout = { ...props, wide, paired };

  return shows(layout) && <ServerDetails {...layout} />;
}

// Nothing to say: a row with no name, dot or Reconnecting would only push the choices down.
const shows = (layout: ServerLayout): boolean =>
  !layout.connected || (layout.paired && (layout.showsDot || layout.showsName));

const namesServer = (layout: ServerLayout): boolean =>
  layout.paired && layout.showsName;

function ServerDetails(props: ServerLayout): React.JSX.Element {
  return (
    <View className={serverClassName(props.wide)}>
      <View className={contentClassName(props.wide)}>
        {namesServer(props) && (
          <ServerName name={props.name} wide={props.wide} />
        )}
        {props.showsDot && <ServerConnection connected={props.connected} />}
        <ServerReconnecting connected={props.connected} />
      </View>
    </View>
  );
}

// On a phone the name reads at the pills' size; wide, it keeps the row's body size.
function ServerName({
  name,
  wide,
}: Pick<ServerLayout, 'name' | 'wide'>): React.JSX.Element {
  return (
    <>
      <Icon
        name="computer"
        size={wide ? undefined : 'sm'}
        className="text-muted-foreground"
      />
      <Text
        numberOfLines={1}
        role={wide ? 'body' : 'control'}
        className="min-w-0 shrink"
      >
        {name}
      </Text>
    </>
  );
}

// The Server's connection, green while it answers and amber while the App retries.
export function ServerConnection({
  connected,
}: Pick<ServerLocationProps, 'connected'>): React.JSX.Element {
  return (
    <View
      role="img"
      accessibilityLabel={connected ? 'Connected' : 'Reconnecting'}
      className={cn(
        'size-1.75 shrink-0 rounded-full',
        connected ? 'bg-success' : 'bg-warning',
      )}
    />
  );
}

/*
 * On a phone the line stacks with the Project and checkout pills, so it takes a pill's touch height and its icon and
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
