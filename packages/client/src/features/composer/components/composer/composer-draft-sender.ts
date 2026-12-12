import { playSessionHaptic } from '../../../../lib/product/haptics/session-haptics';
import type { ComposerLayout, ComposerProps } from './composer-types';

// Send answers the press with a haptic, only when it sends: a disabled or busy Send does nothing.
export function draftSender(
  props: ComposerProps,
  state: ComposerLayout['sendState'],
  steer = false,
): () => void {
  const submit = steer ? modifiedSender(props) : props.onSend;

  return () => {
    if (state !== 'ready') return;

    (props.haptic ?? playSessionHaptic)('send');
    submit(props.draft);
  };
}

function modifiedSender(props: ComposerProps): ComposerProps['onSend'] {
  if (props.queueEdit) return props.onSend;

  return props.onSteer ?? props.onSend;
}
