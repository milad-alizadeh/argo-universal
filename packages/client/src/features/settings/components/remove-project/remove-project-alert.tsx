import { productName } from '@repo/contracts/product-identity';
import { Alert, type AlertAction } from '@repo/kit/primitives/overlays/alert';
import type * as React from 'react';

export interface RemoveProjectAlertProps {
  open: boolean;
  projectName: string;
  // Why the Server refused the last try, shown in place of the usual message so the person can try again.
  error?: string;
  onRemove: () => void;
  // Cancel, or the system closing the alert: the Project stays.
  onClose: () => void;
}

export const removeProjectCopy = {
  title: (name: string): string => `Remove ${name}?`,
  message: `${productName} forgets this Project and archives its Sessions. The folder and its files stay.`,
  remove: 'Remove',
  cancel: 'Cancel',
};

// Every platform asks before a Project goes: the Settings row and the Project's own menu open the same alert.
export function RemoveProjectAlert(
  props: RemoveProjectAlertProps,
): React.JSX.Element {
  return (
    <Alert
      open={props.open}
      onOpenChange={(open) => !open && props.onClose()}
      title={removeProjectCopy.title(props.projectName)}
      message={props.error ?? removeProjectCopy.message}
      actions={removeActions(props.onRemove)}
    />
  );
}

const removeActions = (onRemove: () => void): AlertAction[] => [
  { label: removeProjectCopy.cancel, role: 'cancel' },
  { label: removeProjectCopy.remove, tone: 'danger', onPress: onRemove },
];
