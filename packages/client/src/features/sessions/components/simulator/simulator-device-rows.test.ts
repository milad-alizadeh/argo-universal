import type { SimulatorDevice } from '@repo/contracts';
import { expect, it } from 'vitest';
import { deviceRows, outsideShutdowns } from './simulator-device-rows';

const poolName = 'Argo Pool 3';

const model = 'iPhone 18 Pro';

const pool = (udid: string): SimulatorDevice => ({
  udid,
  name: poolName,
  modelName: model,
  family: 'iphone',
  booted: true,
  iosVersion: '27.2',
});

it('gives every device its own row id when two devices share a title', () => {
  const rows = deviceRows({
    devices: [pool('A'), pool('B')],
    selected: 'B',
  });

  expect(rows.map(({ title }) => title)).toEqual([
    `${poolName} · ${model} · iOS 27.2`,
    `${poolName} · ${model} · iOS 27.2`,
  ]);
  expect(rows.map(({ id }) => id)).toEqual(['A', 'B']);
  expect(rows.map(({ selected }) => selected)).toEqual([false, true]);
});

const leased = (
  udid: string,
  use: Extract<NonNullable<SimulatorDevice['use']>, { kind: 'leased' }>,
): SimulatorDevice => ({ ...pool(udid), use });

const held = {
  kind: 'leased' as const,
  project: 'Argo',
  session: 'Fix onboarding dots',
  checkout: 'rapid-tundra',
  current: false,
};

const rows = deviceRows({
  selected: 'mine',
  devices: [
    { ...pool('person'), name: 'My iPhone', modelName: 'iPhone 16' },
    { ...pool('spare'), use: { kind: 'spare' } },
    leased('theirs', { ...held, session: 'Add Android Maestro flow' }),
    leased('mine', { ...held, current: true }),
  ],
});

it("lists this Checkout's device first, then other holders', spares and the person's devices", () => {
  expect(rows.map(({ id }) => id)).toEqual([
    'mine',
    'theirs',
    'spare',
    'person',
  ]);
});

it('reads a held device as its Session over its Project, Checkout and model, with the dot telling this Session from another', () => {
  expect(rows[0]).toMatchObject({
    title: 'Fix onboarding dots',
    detail: `In use now · Argo · rapid-tundra · ${model}`,
    mark: 'current',
  });
  expect(rows[1]).toMatchObject({
    title: 'Add Android Maestro flow',
    detail: `Argo · rapid-tundra · ${model}`,
    mark: 'other',
  });
});

it('leads with the Checkout when the holder has no Session, without saying it twice', () => {
  const [row] = deviceRows({
    selected: null,
    devices: [leased('a', { ...held, session: null })],
  });

  expect(row).toMatchObject({
    title: 'rapid-tundra',
    detail: `Argo · ${model}`,
  });
});

it('reads a free pool device as a spare, and leaves the person’s device as it was, on one line', () => {
  expect(rows[2]).toMatchObject({
    title: poolName,
    detail: `Spare · ${model} · iOS 27.2`,
    mark: 'none',
  });
  expect(rows[3]).toMatchObject({
    title: 'My iPhone · iPhone 16 · iOS 27.2',
    detail: undefined,
    mark: 'none',
  });
});

it('draws one hairline, above the first device nobody holds, and none when no device is held or all are', () => {
  expect(rows.map(({ divided }) => divided)).toEqual([
    false,
    false,
    true,
    false,
  ]);
  expect(
    deviceRows({ selected: null, devices: [pool('a'), pool('b')] }).some(
      ({ divided }) => divided,
    ),
  ).toBe(false);
  expect(
    deviceRows({
      selected: null,
      devices: [leased('a', held), leased('b', held)],
    }).some(({ divided }) => divided),
  ).toBe(false);
});

it('marks the shown device selected whatever its group', () => {
  expect(rows.map(({ selected }) => selected)).toEqual([
    true,
    false,
    false,
    false,
  ]);
});

const outside = (udid: string, name: string): SimulatorDevice => ({
  ...pool(udid),
  name,
  use: { kind: 'outside' },
});

it('says a device booted outside Argo is, and keeps its name so the person can find it', () => {
  const [row] = deviceRows({
    selected: null,
    devices: [outside('lane', 'Silverstone')],
  });

  expect(row).toMatchObject({
    title: `Silverstone · ${model} · iOS 27.2`,
    detail: 'Booted outside Argo',
    mark: 'none',
  });
});

it('offers to shut down each Simulator booted outside Argo, and nothing else', () => {
  expect(
    outsideShutdowns({
      devices: [
        outside('lane', 'Silverstone'),
        outside('spareLane', 'Baku · spare'),
        leased('mine', { ...held, current: true }),
        pool('person'),
      ],
    }),
  ).toEqual([
    { udid: 'lane', label: 'Shut down Silverstone', tone: 'danger' },
    { udid: 'spareLane', label: 'Shut down Baku · spare', tone: 'danger' },
  ]);
});

it('offers no shutdown when nothing is booted outside Argo', () => {
  expect(outsideShutdowns({ devices: [pool('a')] })).toEqual([]);
});
