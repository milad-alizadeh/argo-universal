import { Alert } from '@repo/kit/primitives/overlays/alert';
import type * as React from 'react';

export interface McpDisconnectAlertProps {
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDisconnect: () => void;
}

// The native Alert before a Disconnect, which reaches every Project on the Server at once.
export const McpDisconnectAlert = ({
  name,
  open,
  onOpenChange,
  onDisconnect,
}: McpDisconnectAlertProps): React.JSX.Element => (
  <Alert
    open={open}
    onOpenChange={onOpenChange}
    title={`Disconnect ${name}?`}
    message={`Sessions in every Project on this Server stop using ${name} at once.`}
    actions={[
      { label: 'Cancel', role: 'cancel' },
      { label: 'Disconnect', tone: 'danger', onPress: onDisconnect },
    ]}
  />
);
