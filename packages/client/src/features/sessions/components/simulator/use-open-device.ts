import type { SimulatorDevice } from '@repo/contracts';
import { useEffect } from 'react';
import type { SessionSimulator } from './simulator-types';

/*
 * Showing the Simulator with nothing open opens the device the Server picks. Returns the open device, which a
 * reconnecting strip names.
 */
export function useOpenDevice({
  status,
  onOpen,
}: Pick<SessionSimulator, 'status' | 'onOpen'>): SimulatorDevice | undefined {
  const empty =
    status.available && status.phase === null && status.selected === null;

  useEffect(() => {
    if (empty) onOpen();
  }, [empty, onOpen]);

  return status.devices.find(({ udid }) => udid === status.selected);
}
