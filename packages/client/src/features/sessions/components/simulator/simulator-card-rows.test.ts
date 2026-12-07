import type {
  SimulatorDevice,
  SimulatorPhase,
  SimulatorStatus,
} from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import { simulatorCardRows } from './simulator-card-rows';

const device = (
  udid: string,
  extra: Partial<SimulatorDevice> = {},
): SimulatorDevice => ({
  udid,
  name: `Argo Pool ${udid}`,
  modelName: 'iPhone 18 Pro',
  family: 'iphone',
  booted: true,
  iosVersion: '27.2',
  ...extra,
});

const lease = (current: boolean): SimulatorDevice['use'] => ({
  kind: 'leased',
  current,
  project: 'argo-universal',
  session: 'Fix onboarding dots',
  checkout: 'calm-river',
});

const status = (over: Partial<SimulatorStatus>): SimulatorStatus => ({
  available: true,
  devices: [],
  selected: null,
  build: 'installed',
  appRun: null,
  phase: null,
  control: 'agent',
  ...over,
});

describe('simulatorCardRows', () => {
  it('lists the device lent to this Checkout, not other Checkouts’ or spares', () => {
    const rows = simulatorCardRows(
      status({
        devices: [
          device('1', { use: lease(false) }),
          device('2', { use: { kind: 'spare' } }),
          device('3', { use: lease(true) }),
          device('4'),
        ],
      }),
    );

    expect(rows.map(({ udid }) => udid)).toEqual(['3']);
  });

  it('also lists the booted device the viewer has open, once', () => {
    const rows = simulatorCardRows(
      status({
        selected: '4',
        devices: [device('3', { use: lease(true) }), device('4')],
      }),
    );

    expect(rows.map(({ udid }) => udid)).toEqual(['3', '4']);
  });

  it('leaves out a shut-down device the viewer last showed', () => {
    const rows = simulatorCardRows(
      status({ selected: '4', devices: [device('4', { booted: false })] }),
    );

    expect(rows).toEqual([]);
  });

  it('has no rows when no app in the Checkout can open in a Simulator', () => {
    const rows = simulatorCardRows(
      status({ available: false, devices: [device('3', { use: lease(true) })] }),
    );

    expect(rows).toEqual([]);
  });

  it('names the device, its model and iOS, with its icon', () => {
    const [row] = simulatorCardRows(
      status({ devices: [device('3', { use: lease(true), family: 'ipad' })] }),
    );

    expect(row).toMatchObject({
      title: 'Argo Pool 3',
      detail: 'iPhone 18 Pro · iOS 27.2',
      icon: 'ipad',
    });
  });

  it.each<[SimulatorPhase, string]>([
    [{ kind: 'starting', steps: [] }, 'starting'],
    [{ kind: 'reconnecting', attempts: 1 }, 'starting'],
    [{ kind: 'live' }, 'ready'],
    [{ kind: 'failed', step: 'boot', reason: 'x', runName: null }, 'crashed'],
  ])('shows the open device’s %j as a Run’s %s', (phase, state) => {
    const [row] = simulatorCardRows(
      status({
        selected: '3',
        phase,
        devices: [device('3', { use: lease(true) })],
      }),
    );

    expect(row?.status).toBe(state);
  });

  it('shows a booted device the viewer does not have open as ready', () => {
    const [row] = simulatorCardRows(
      status({ devices: [device('3', { use: lease(true) })] }),
    );

    expect(row).toMatchObject({ status: 'ready', selected: false });
  });
});
