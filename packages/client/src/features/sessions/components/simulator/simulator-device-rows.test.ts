import type { SimulatorDevice } from '@repo/contracts';
import { expect, it } from 'vitest';
import { deviceRows } from './simulator-device-rows';

const pool = (udid: string): SimulatorDevice => ({
  udid,
  name: 'Argo Pool 3',
  modelName: 'iPhone 18 Pro',
  family: 'iphone',
  booted: true,
  iosVersion: '27.2',
});

it('gives every device its own row id when two devices share a title', () => {
  const rows = deviceRows({
    devices: [pool('A'), pool('B')],
    selected: 'B',
  });

  expect(rows.map(({ label }) => label)).toEqual([
    'Argo Pool 3 · iPhone 18 Pro · iOS 27.2',
    'Argo Pool 3 · iPhone 18 Pro · iOS 27.2',
  ]);
  expect(rows.map(({ id }) => id)).toEqual(['A', 'B']);
  expect(rows.map(({ selected }) => selected)).toEqual([false, true]);
});
