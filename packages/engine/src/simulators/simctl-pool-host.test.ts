import { expect, it } from 'vitest';
import { settingsFrom } from './simctl-pool-host';

it('reads the pool limits from the environment and ignores what is not valid', () => {
  expect(
    settingsFrom(
      {
        ARGO_SIMULATOR_SPARES: '2',
        ARGO_SIMULATOR_SPARE_STATE: 'booted',
        ARGO_SIMULATOR_MAX_LEASED: '3',
        ARGO_SIMULATOR_LOAD_LIMIT: '50',
      },
      { isolated: false },
    ),
  ).toEqual({
    spares: 2,
    keep: 3,
    spareState: 'booted',
    maxLeased: 3,
    loadLimit: 50,
  });
  expect(
    settingsFrom(
      {
        ARGO_SIMULATOR_SPARES: 'many',
        ARGO_SIMULATOR_SPARE_STATE: 'warm',
        ARGO_SIMULATOR_MAX_LEASED: '0',
      },
      { isolated: false },
    ),
  ).toEqual({});
});

it('makes a Server with its own ARGO_HOME, or a test, keep no spares unless asked', () => {
  expect(settingsFrom({}, { isolated: true })).toEqual({ spares: 0, keep: 0 });
  expect(settingsFrom({}, { isolated: false })).toEqual({});
  expect(
    settingsFrom({ ARGO_SIMULATOR_SPARES: '1' }, { isolated: true }),
  ).toEqual({ spares: 1, keep: 2 });
});
