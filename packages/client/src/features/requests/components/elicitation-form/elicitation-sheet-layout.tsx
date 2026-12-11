import type { SheetProps } from '@repo/kit/primitives/overlays/sheet';
import { useEffect, useRef, type ReactElement } from 'react';
import { Platform, View } from 'react-native';
import { useRequestKeyboard } from '../../hooks/use-request-keyboard';
import { RequestError } from '../request-card/request-card';
import { RequestSheet } from '../request-card/request-sheet';
import { ElicitationActions } from './elicitation-actions';
import {
  cancel,
  ElicitationBody,
  type ElicitationView,
} from './elicitation-body';
import type { ElicitationFormProps } from './elicitation-form-props';

type ViewProps = { view: ElicitationView };

const inset = Platform.OS !== 'web';

export function ElicitationSheetLayout({ view }: ViewProps): ReactElement {
  return (
    <RequestSheet
      label={view.props.request.message}
      inset={inset}
      state={view.state}
      actions={
        <ElicitationActions {...view.actions} inactive={view.inactive} />
      }
      {...useSheetDismissal(view.props)}
    >
      <SheetBody view={view} />
    </RequestSheet>
  );
}

function SheetBody({ view }: ViewProps): ReactElement {
  const nativeID = useSheetKeyboard(view);
  const answered = view.state.kind === 'answered';

  return (
    <View nativeID={nativeID} className={answered ? 'opacity-50' : undefined}>
      <ElicitationBody view={view} inset={inset} />
      {view.validation}
      <RequestError error={view.error} />
    </View>
  );
}

// The sheet only draws narrow, so its card keys as a narrow one does.
const useSheetKeyboard = (view: ElicitationView): string =>
  useRequestKeyboard({
    inactive: view.inactive,
    wide: false,
    onEnter: view.onEnter,
    onEscape: () => cancel(view),
  });

type SheetDismissal = Pick<SheetProps, 'dismissible' | 'onOpenChange'>;

function useSheetDismissal(props: ElicitationFormProps): SheetDismissal {
  const dismissible = props.state.kind === 'open';
  const cancelOnce = useCancelOnce(props);

  return {
    dismissible,
    onOpenChange: (open): void => {
      if (!open && dismissible) cancelOnce();
    },
  };
}

// The sheet may report its close more than once; only the first cancels, until the request or its error changes.
function useCancelOnce(props: ElicitationFormProps): () => void {
  const dismissed = useRef(false);
  useEffect(() => {
    dismissed.current = false;
  }, [props.request.requestId, props.error]);

  return (): void => {
    if (dismissed.current) return;
    dismissed.current = true;
    props.onAnswer({ action: 'cancel' });
  };
}
