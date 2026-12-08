import { Icon } from '@repo/kit/primitives/content/icon';
import { StatusDot } from '@repo/kit/primitives/status/status-dot';
import type * as React from 'react';
import { View } from 'react-native';
import type { AppServerState } from './app-server';
import { serverStateLabel, serverStateTone } from './server-state-presentation';

export interface ServerStatusDotProps {
  state: AppServerState;
  // A Server holding a Session that waits on the reader takes the info tone in place of its state's.
  needsAttention?: boolean;
  // Off where the words beside the mark already say the state, as a Sessions tab's own label does.
  spoken?: boolean;
  testID?: string;
}

/*
 * A Server's connection, drawn one way everywhere: the kit's status dot at its default size, in the state's tone.
 * It always comes first, before the Server's computer glyph and name, as the Sessions tabs draw it.
 */
export function ServerStatusDot({
  state,
  needsAttention,
  spoken = true,
  testID,
}: ServerStatusDotProps): React.JSX.Element {
  return (
    <StatusDot
      tone={needsAttention ? 'info' : serverStateTone(state)}
      accessibilityLabel={spoken ? serverStateLabel(state) : undefined}
      testID={testID}
    />
  );
}

interface ServerMarkProps extends ServerStatusDotProps {
  // A tab dims its glyph while another tab is chosen.
  iconTone?: 'neutral' | 'muted';
}

// The dot, then the computer glyph: what stands before a Server's name in a tab, a line or a choice.
export function ServerMark({
  iconTone,
  ...dot
}: ServerMarkProps): React.JSX.Element {
  return (
    <View className="shrink-0 flex-row items-center gap-2">
      <ServerStatusDot {...dot} />
      <Icon name="computer" tone={iconTone} />
    </View>
  );
}
