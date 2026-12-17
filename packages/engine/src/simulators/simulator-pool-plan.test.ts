import { describe, expect, it } from 'vitest';
import {
  crowding,
  nextPoolName,
  outsideBooted,
  pickDevice,
  planPool,
  planSweep,
  type PoolDevice,
  type PoolRecord,
  templateOf,
} from './simulator-pool-plan';

const runtimeId = 'com.apple.CoreSimulator.SimRuntime.iOS-27-2';

const deviceTypeOf = (id: string): string =>
  `com.apple.CoreSimulator.SimDeviceType.${id}`;

const template = {
  deviceType: deviceTypeOf('iPhone-18-Pro'),
  runtime: runtimeId,
};

const device = (udid: string, extra: Partial<PoolDevice> = {}): PoolDevice => ({
  udid,
  name: udid,
  booted: false,
  ...template,
  ...extra,
});

const mine = { projectId: 'p', checkoutPath: '/mine' };

const theirs = { projectId: 'p', checkoutPath: '/theirs' };

const lease = (
  udid: string,
  checkout = theirs,
  usedAt = 0,
): PoolRecord['leases'][number] => ({
  udid,
  checkout,
  leasedAt: 0,
  usedAt,
});

const recordOf = (
  udids: string[],
  leases: PoolRecord['leases'] = [],
): PoolRecord => ({
  devices: udids.map((udid) => ({ udid, name: `Argo Pool ${udid}` })),
  leases,
});

describe('pickDevice', () => {
  it('keeps the device the Checkout already leases', () => {
    const record = recordOf(['A', 'B'], [lease('B', mine)]);

    expect(
      pickDevice(record, [device('A', { booted: true }), device('B')], {
        checkout: mine,
        template,
      }),
    ).toEqual({ kind: 'held', udid: 'B' });
  });

  it('claims a free booted pool device before a shut-down one', () => {
    const record = recordOf(['A', 'B']);

    expect(
      pickDevice(record, [device('A'), device('B', { booted: true })], {
        checkout: mine,
        template,
      }),
    ).toEqual({ kind: 'claim', udid: 'B' });
  });

  it('claims a free shut-down pool device before making one', () => {
    expect(
      pickDevice(recordOf(['A']), [device('A')], { checkout: mine, template }),
    ).toEqual({ kind: 'claim', udid: 'A' });
  });

  it("never takes another Checkout's device, a person's device or one of another type", () => {
    const record = recordOf(['A', 'C'], [lease('A')]);

    const listed = [
      device('A', { booted: true }),
      device('PERSON', { booted: true }),
      device('C', { booted: true, runtime: 'iOS-26-0' }),
    ];

    expect(pickDevice(record, listed, { checkout: mine, template })).toEqual({
      kind: 'create',
    });
  });

  it('leases anew when the leased device was deleted elsewhere', () => {
    const record = recordOf(['A', 'B'], [lease('GONE', mine)]);

    expect(
      pickDevice(record, [device('B')], { checkout: mine, template }),
    ).toEqual({ kind: 'claim', udid: 'B' });
  });
});

const lane = (udid: string): PoolDevice =>
  device(udid, { booted: true, name: `${udid} · spare` });

describe('crowding', () => {
  const full = { cap: 2 };

  it('lets a Server holding no device through, however many others booted', () => {
    const record = recordOf(['A']);
    const listed = [device('A'), lane('LANE1'), lane('LANE2'), lane('LANE3')];

    expect(
      crowding({
        record,
        listed,
        pick: { kind: 'claim', udid: 'A' },
        ...full,
      }),
    ).toBeUndefined();
  });

  it('holds a lease back, naming what is booted outside, once this Server leases one at a full Mac', () => {
    const record = recordOf(['A', 'B'], [lease('A', mine)]);

    const listed = [
      device('A', { booted: true }),
      device('B'),
      lane('LANE1'),
      lane('LANE2'),
    ];

    expect(
      crowding({
        record,
        listed,
        pick: { kind: 'claim', udid: 'B' },
        ...full,
      }),
    ).toEqual({ held: 3, outside: ['LANE1 · spare', 'LANE2 · spare'] });
  });

  it('holds a lease back when a booted device of this pool fills the Mac without a lease', () => {
    const record = recordOf(['A', 'B']);

    const listed = [
      device('A', { booted: true }),
      device('B', { booted: true }),
      lane('LANE1'),
    ];

    // Two of this pool's own are booted as spares, so this Server has as much in use as the cap allows.
    expect(
      crowding({ record, listed, pick: { kind: 'create' }, ...full }),
    ).toEqual({ held: 3, outside: ['LANE1 · spare'] });
  });

  it('never holds back the device a Checkout already holds', () => {
    const record = recordOf(['A'], [lease('A', mine)]);

    const listed = [
      device('A', { booted: true }),
      lane('LANE1'),
      lane('LANE2'),
    ];

    expect(
      crowding({ record, listed, pick: { kind: 'held', udid: 'A' }, ...full }),
    ).toBeUndefined();
  });
});

describe('outsideBooted', () => {
  it('names only the booted devices the pool does not own', () => {
    const record = recordOf(['A', 'B'], [lease('A', mine)]);

    const listed = [
      device('A', { booted: true }),
      device('B', { booted: true }),
      device('LANE', { booted: true, name: 'Silverstone' }),
      device('OFF', { name: 'Monza' }),
    ];

    expect(outsideBooted(record, listed)).toEqual(['Silverstone']);
  });
});

describe('planPool', () => {
  const limits = { spares: 2, keep: 3, spareState: 'booted' as const };

  it('boots shut-down devices before creating spares', () => {
    expect(planPool([device('A')], { template, warm: true, limits })).toEqual({
      remove: [],
      boot: ['A'],
      shutdown: [],
      create: 1,
    });
  });

  it('deletes free devices beyond the cap, shut-down ones first', () => {
    const free = [
      device('A', { booted: true }),
      device('B'),
      device('C', { booted: true }),
      device('D'),
      device('E', { booted: true }),
    ];

    expect(planPool(free, { template, warm: true, limits })).toEqual({
      remove: ['B', 'D'],
      boot: [],
      shutdown: ['E'],
      create: 0,
    });
  });

  it('deletes free devices of another type or runtime', () => {
    expect(
      planPool([device('OLD', { runtime: 'iOS-26-0' }), device('A')], {
        template,
        warm: true,
        limits: { spares: 1, keep: 1, spareState: 'booted' },
      }),
    ).toEqual({ remove: ['OLD'], boot: ['A'], shutdown: [], create: 0 });
  });

  it('shuts the free devices down while the pool is cold and creates none', () => {
    expect(
      planPool([device('A', { booted: true }), device('B')], {
        template,
        warm: false,
        limits,
      }),
    ).toEqual({ remove: [], boot: [], shutdown: ['A'], create: 0 });
  });
  describe('with shut-down spares', () => {
    const shutDown = { spares: 1, keep: 2, spareState: 'shutdown' as const };

    it('makes a spare without booting any device', () => {
      expect(planPool([], { template, warm: true, limits: shutDown })).toEqual({
        remove: [],
        boot: [],
        shutdown: [],
        create: 1,
      });
    });

    it('keeps a free device shut down, and shuts a booted one down', () => {
      expect(
        planPool([device('A', { booted: true })], {
          template,
          warm: true,
          limits: shutDown,
        }),
      ).toEqual({ remove: [], boot: [], shutdown: ['A'], create: 0 });
    });
  });
});

describe('planSweep', () => {
  const limits = { idleMs: 1000, legacyAgeMs: 10_000 };
  const now = 100_000;

  it('ends leases idle past the limit, unless the Checkout still uses its Simulator', () => {
    const record = recordOf(
      ['A', 'B', 'C'],
      [lease('A', mine, 0), lease('B', theirs, 0), lease('C', theirs, now)],
    );

    const plan = planSweep(record, [device('A'), device('B'), device('C')], {
      now,
      busy: (checkout) => checkout === mine,
      inSession: () => true,
      limits,
    });

    expect(plan.release.map(({ udid }) => udid)).toEqual(['B']);
  });

  it('forgets devices deleted elsewhere', () => {
    expect(
      planSweep(recordOf(['A', 'GONE']), [device('A')], {
        now,
        busy: () => false,
        inSession: () => true,
        limits,
      }).forget,
    ).toEqual(['GONE']);
  });

  it('deletes only old, shut-down, hand-made Argo devices', () => {
    const old = now - 20_000;

    const listed = [
      device('HAND', { name: 'Argo 2891 Blind QA', lastUsedAt: old }),
      device('BOOTED', {
        name: 'Argo Composer QA',
        booted: true,
        lastUsedAt: old,
      }),
      device('FRESH', { name: 'Argo Fresh QA', lastUsedAt: now - 10 }),
      device('UNKNOWN', { name: 'Argo No Date' }),
      device('PERSON', { name: 'iPhone 18 Pro', lastUsedAt: old }),
      device('LANE', { name: 'Imola · spare', lastUsedAt: old }),
      device('ARGONAUT', { name: 'Argonaut', lastUsedAt: old }),
      device('POOL', { name: 'Argo Pool 1', lastUsedAt: old }),
    ];

    expect(
      planSweep(recordOf([]), listed, {
        now,
        busy: () => false,
        inSession: () => true,
        limits,
      }).legacy,
    ).toEqual(['HAND']);
  });
});

it('names a new device with the first free pool number', () => {
  expect(
    nextPoolName({
      devices: [
        { udid: 'A', name: 'Argo Pool 1' },
        { udid: 'B', name: 'Argo Pool 3' },
      ],
      leases: [],
    }),
  ).toBe('Argo Pool 2');
});

interface ListedType {
  identifier: string;
  name: string;
}

const iphone = (id: string, name: string): ListedType => ({
  identifier: deviceTypeOf(id),
  name,
});

describe('templateOf', () => {
  it("picks the newest plain iOS runtime's newest Pro iPhone", () => {
    expect(
      templateOf([
        {
          identifier: 'com.apple.CoreSimulator.SimRuntime.iOS-26-0',
          version: '26.0',
          supportedDeviceTypes: [iphone('iPhone-17-Pro', 'iPhone 17 Pro')],
        },
        {
          identifier: 'com.apple.CoreSimulator.SimRuntime.iOS-27-2-iPhone19-4',
          version: '27.2',
          supportedDeviceTypes: [iphone('iPhone-Duo', 'iPhone Duo')],
        },
        {
          identifier: runtimeId,
          version: '27.2',
          supportedDeviceTypes: [
            iphone('iPhone-17-Pro', 'iPhone 17 Pro'),
            iphone('iPhone-18-Pro-Max', 'iPhone 18 Pro Max'),
            iphone('iPhone-18-Pro', 'iPhone 18 Pro'),
            { identifier: 'iPad', name: 'iPad Pro' },
          ],
        },
      ]),
    ).toEqual(template);
  });

  it('falls back to the first iPhone, and to nothing without one', () => {
    const runtime = runtimeId;

    expect(
      templateOf([
        {
          identifier: runtime,
          version: '27.2',
          supportedDeviceTypes: [iphone('iPhone-Air', 'iPhone Air')],
        },
      ]),
    ).toEqual({
      deviceType: deviceTypeOf('iPhone-Air'),
      runtime,
    });
    expect(
      templateOf([
        { identifier: runtime, version: '27.2', supportedDeviceTypes: [] },
      ]),
    ).toBeUndefined();
  });
});
