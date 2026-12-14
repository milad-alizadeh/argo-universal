import type { SimulatorDevice, SimulatorStatus } from '@repo/contracts';
import { useEffect } from 'react';
import type { SessionSimulator } from './simulator-types';

/*
 * Whether the view opens a device by itself: only the one this Checkout already leases, which costs no new Simulator.
 * Otherwise the person starts one, so a Session that never needs a Simulator never takes a place at the Mac's cap (ADR-0074).
 */
export const opensByItself = ({
  devices,
}: Pick<SimulatorStatus, 'devices'>): boolean =>
  devices.some(({ use }) => use?.kind === 'leased' && use.current);

// Nothing open and nothing starting.
export const isEmpty = ({
  phase,
  selected,
}: Pick<SimulatorStatus, 'phase' | 'selected'>): boolean =>
  phase === null && selected === null;

// Nothing open yet, and the device this Checkout leases is reopened rather than started.
export const reopens = (status: SimulatorStatus): boolean =>
  isEmpty(status) && opensByItself(status);

/*
 * Showing the Simulator with nothing open reopens the device this Checkout leases. Returns the open device, which a
 * reconnecting strip names.
 */
export function useOpenDevice({
  status,
  onOpen,
}: Pick<SessionSimulator, 'status' | 'onOpen'>): SimulatorDevice | undefined {
  const reopen = status.available && reopens(status);

  useEffect(() => {
    if (reopen) onOpen();
  }, [reopen, onOpen]);

  return status.devices.find(({ udid }) => udid === status.selected);
}
