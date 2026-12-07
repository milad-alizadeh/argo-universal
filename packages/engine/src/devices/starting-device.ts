import type { Database } from '@repo/db';
import type { RpcIdentity } from '../rpc';
import type { StartingDevice } from '../sessions';
import { serverDeviceFacts } from '../system';
import { readDeviceById } from './paired-device';

// The Device a Connection proved, as a Session it starts records it; a Paired Device unpaired since its call has no row and says nothing.
export function startingDevice(
  database: Database,
  identity: RpcIdentity,
): StartingDevice | undefined {
  if (identity.serverDevice)
    return { type: 'device', ...serverDeviceFacts(), serverDevice: true };

  const row = readDeviceById(database, identity.deviceId);

  return (
    row && {
      type: 'device',
      name: row.name,
      platform: row.platform,
      serverDevice: false,
    }
  );
}
