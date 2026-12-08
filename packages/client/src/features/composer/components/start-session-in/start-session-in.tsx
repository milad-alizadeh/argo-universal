import type * as React from 'react';
import { View } from 'react-native';
import { useContentWide } from '#lib/product/content-layout';
import { ServerLocation } from './server-location';
import { SessionCheckoutControl } from './session-checkout-control';
import { SessionProjectControl } from './session-project-control';
import { SessionServerControl } from './session-server-control';
import type { StartSessionInProps } from './start-session-types';

export type { StartSessionInProps } from './start-session-types';

export function StartSessionIn(props: StartSessionInProps): React.JSX.Element {
  const wide = useContentWide();
  const several = props.servers.length > 1;

  return (
    <View {...startLocationProps(wide)}>
      <ServerLocation
        name={props.serverName}
        connected={props.serverConnected}
        showsName={!several}
        // A phone's stacked Server pill carries the dot after the Server's name.
        showsDot={wide || !several}
      />
      <SessionServerControl props={props} wide={wide} />
      <SessionProjectControl props={props} wide={wide} />
      {!wide && <SessionCheckoutControl {...props} />}
    </View>
  );
}

function startLocationProps(wide: boolean): React.ComponentProps<typeof View> {
  return {
    accessibilityLabel: 'Start the Session in',
    className: wide
      ? 'flex-row items-center justify-center gap-4'
      : 'w-full gap-2',
  };
}
