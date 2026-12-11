import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { Tooltip } from '@repo/kit/primitives/overlays/tooltip';
import { StatusDot } from '@repo/kit/primitives/status/status-dot';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { Platform, View } from 'react-native';
import type { ComposerConversationElsewhere } from './composer-types';

export const callPointerId = 'composer-call-pointer';

// The voice button's own look: on the web the see-through glass of the call buttons, elsewhere Send's circle.
const pointerProps = (
  elsewhere: ComposerConversationElsewhere,
): React.ComponentProps<typeof IconButton> => ({
  testID: callPointerId,
  accessibilityLabel: `Call in ${elsewhere.title}`,
  icon: 'voice-bars',
  variant: Platform.OS === 'web' ? 'secondary' : 'primary',
  glass: Platform.OS === 'web',
  size: 'sm',
  control: true,
  onPress: elsewhere.onOpen,
});

// A live call, shown as the running Session's dot on the button's corner.
function LiveDot({ inset }: { inset: boolean }): React.JSX.Element {
  return (
    <View
      className={cn(
        'pointer-events-none absolute',
        inset ? 'top-1.5 right-1.5' : '-top-0.5 -right-0.5',
      )}
    >
      <StatusDot tone="success" pulse />
    </View>
  );
}

/*
 * The call runs in another Session: in the voice button's place, the same round button with a live dot, which takes
 * the person to the call. It names the call only in its tooltip and spoken label.
 */
export function ComposerCallPointer({
  elsewhere,
  inset,
  insetCircle,
}: {
  elsewhere: ComposerConversationElsewhere;
  inset: boolean;
  insetCircle?: React.ComponentProps<typeof IconButton>['insetCircle'];
}): React.JSX.Element {
  const props = pointerProps(elsewhere);

  return (
    <View>
      <Tooltip label={props.accessibilityLabel}>
        <IconButton {...props} inset={inset} insetCircle={insetCircle} />
      </Tooltip>
      <LiveDot inset={inset} />
    </View>
  );
}
