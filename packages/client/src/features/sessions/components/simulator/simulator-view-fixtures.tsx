import type {
  SimulatorDevice,
  SimulatorSkin,
  SimulatorStatus,
} from '@repo/contracts';
import { Text } from '@repo/kit/primitives/content/text';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import type { SessionSimulator } from './simulator-types';

const proModel = 'iPhone 17 Pro';

const iphone17Pro: SimulatorDevice = {
  udid: 'iphone-17-pro',
  name: 'Checkout QA',
  modelName: proModel,
  family: 'iphone',
  booted: true,
  iosVersion: '27.2',
};

const iphone17: SimulatorDevice = {
  udid: 'iphone-17',
  name: 'iPhone 17',
  modelName: 'iPhone 17',
  family: 'iphone',
  booted: true,
  iosVersion: '27.1',
};

const iphone17ProMax: SimulatorDevice = {
  udid: 'iphone-17-pro-max',
  name: 'iPhone 17 Pro Max',
  family: 'iphone',
  booted: false,
  iosVersion: '27.2',
};

const ipadPro13: SimulatorDevice = {
  udid: 'ipad-pro-13',
  name: 'iPad Pro 13-inch',
  family: 'ipad',
  booted: false,
  iosVersion: '27.2',
};

const ipadMini: SimulatorDevice = {
  udid: 'ipad-mini',
  name: 'iPad mini',
  family: 'ipad',
  booted: false,
  iosVersion: '27.2',
};

// Pool devices (ADR-0074): one this Checkout leases, one another Session's, a spare, and the person's own iPhone above.
const poolDevice = (
  n: number,
  use: NonNullable<SimulatorDevice['use']>,
): SimulatorDevice => ({
  udid: `argo-pool-${n}`,
  name: `Argo Pool ${n}`,
  modelName: proModel,
  family: 'iphone',
  booted: use.kind === 'leased',
  iosVersion: '27.2',
  use,
});

const onboardingSession = 'Fix onboarding carousel dots';

const onboardingCheckout = 'rapid-tundra';

const leasedBy = (
  session: string | null,
  checkout: string,
  current: boolean,
): NonNullable<SimulatorDevice['use']> => ({
  kind: 'leased',
  project: 'Argo',
  session,
  checkout,
  current,
});

const poolDevices = [
  iphone17,
  poolDevice(2, leasedBy('Add Android Maestro flow', 'calm-harbor', false)),
  poolDevice(1, leasedBy(onboardingSession, onboardingCheckout, true)),
  poolDevice(3, { kind: 'spare' }),
  poolDevice(4, leasedBy(null, 'quiet-quartz', false)),
];

const devices = [iphone17Pro, iphone17, iphone17ProMax, ipadPro13, ipadMini];

// A Simulator another tool booted, such as arena-mobile's Native Lane, which names its devices after circuits (ADR-0074).
const outsideDevice = (name: string): SimulatorDevice => ({
  udid: `outside-${name}`,
  name,
  modelName: proModel,
  family: 'iphone',
  booted: true,
  iosVersion: '27.2',
  use: { kind: 'outside' },
});

// The app on the device, drawn as a still: the preview's live picture is a slot.
export function AppScreen(): ReactElement {
  return (
    <View className="flex-1 justify-end gap-2 bg-card p-5">
      <Text role="title">Find quiet trails near you</Text>
      <Text tone="muted">
        Save routes offline and see who else is out today.
      </Text>
    </View>
  );
}

const live: SimulatorStatus = {
  available: true,
  devices,
  selected: iphone17Pro.udid,
  build: 'metro',
  appRun: 'expo',
  phase: { kind: 'live' },
  control: 'agent',
};

export const poolLeases: SimulatorStatus = {
  ...live,
  devices: poolDevices,
  selected: 'argo-pool-1',
};

/*
 * This Checkout's lease beside three Simulators booted outside Argo: they count against the Mac's cap, so the device list says
 * so and the More menu offers to shut each one down (ADR-0074).
 */
export const outsideSimulators: SimulatorStatus = {
  ...live,
  devices: [
    poolDevice(1, leasedBy(onboardingSession, onboardingCheckout, true)),
    outsideDevice('Silverstone'),
    outsideDevice('Baku · spare'),
    outsideDevice('Zandvoort · spare'),
    ipadPro13,
  ],
  selected: 'argo-pool-1',
};

// Another Checkout's lease and two Simulators booted outside Argo fill the Mac's cap; this Checkout holds nothing.
const atCapDevices = [
  poolDevice(2, leasedBy('Add Android Maestro flow', 'calm-harbor', false)),
  outsideDevice('Silverstone'),
  outsideDevice('Baku · spare'),
  poolDevice(3, { kind: 'spare' }),
  ipadPro13,
];

// When the waiting lease is refused.
const refusedAt = Date.UTC(2026, 11, 14, 11, 36);

export const waitingAtCap: SimulatorStatus = {
  ...live,
  devices: atCapDevices,
  selected: null,
  build: null,
  phase: { kind: 'waiting', held: 3, cap: 3, refusedAt },
};

// Nothing open, and no device this Checkout leases to reopen: the person starts one.
export const notStarted: SimulatorStatus = {
  ...waitingAtCap,
  phase: null,
};

// The lease was refused at the cap, so no device opened.
export const leaseRefused: SimulatorStatus = {
  ...waitingAtCap,
  phase: {
    kind: 'failed',
    step: 'boot',
    reason:
      'This Mac has 3 Simulators in use, booted or leased, and allows 3; none ended in time.',
    runName: null,
  },
};

export const agentDriving: SimulatorStatus = live;

export const personInControl: SimulatorStatus = { ...live, control: 'person' };

export const installedBuild: SimulatorStatus = { ...live, build: 'installed' };

// A Checkout on Peach, whose one device is live, where the Server Device has both backends.
export const onPeach: SimulatorStatus = {
  ...live,
  backend: 'peach',
  backends: ['apple', 'peach'],
  devices: [
    {
      udid: 'peach-1',
      name: 'Peach iPhone 16',
      family: 'iphone',
      booted: true,
      use: leasedBy(onboardingSession, onboardingCheckout, true),
    },
  ],
  selected: 'peach-1',
};

export const tablet: SimulatorStatus = {
  ...live,
  selected: ipadPro13.udid,
  build: 'installed',
};

// Mid-build, shown with the clock fixed by the story.
export const startingNative: SimulatorStatus = {
  ...live,
  phase: {
    kind: 'starting',
    steps: [
      { step: 'boot', state: 'done', startedAt: null },
      { step: 'build', state: 'current', startedAt: 0 },
      { step: 'metro', state: 'waiting', startedAt: null },
      { step: 'javascript', state: 'waiting', startedAt: null },
    ],
  },
};

// A cached or installed build leaves the native build out.
export const startingCached: SimulatorStatus = {
  ...live,
  phase: {
    kind: 'starting',
    steps: [
      { step: 'boot', state: 'done', startedAt: null },
      { step: 'metro', state: 'current', startedAt: 0 },
      { step: 'javascript', state: 'waiting', startedAt: null },
    ],
  },
};

export const metroFailed: SimulatorStatus = {
  ...live,
  phase: {
    kind: 'failed',
    step: 'metro',
    reason: 'Port 8081 is in use.',
    runName: 'expo',
  },
};

export const buildFailed: SimulatorStatus = {
  ...live,
  phase: {
    kind: 'failed',
    step: 'build',
    reason: 'The native build failed.',
    runName: null,
  },
};

export const reconnecting: SimulatorStatus = {
  ...live,
  phase: { kind: 'reconnecting', attempts: 1 },
};

export const reconnectingLong: SimulatorStatus = {
  ...live,
  phase: { kind: 'reconnecting', attempts: 4 },
};

export const metroStopped: SimulatorStatus = {
  ...live,
  phase: { kind: 'metro-stopped', runName: 'expo' },
};

export const liveMetroStopped = {
  status: { ...live, streaming: true },
  metroRun: { status: 'stopped', onStart: (): void => {} },
} satisfies Pick<SessionSimulator, 'status' | 'metroRun'>;

export const liveMetroCrashed = {
  status: { ...metroFailed, streaming: true },
  metroRun: { status: 'crashed', onStart: (): void => {} },
} satisfies Pick<SessionSimulator, 'status' | 'metroRun'>;

export const liveOpeningApp: SimulatorStatus = {
  ...live,
  streaming: true,
  phase: {
    kind: 'starting',
    steps: [{ step: 'javascript', state: 'current', startedAt: 0 }],
  },
};

export const oneApp: SimulatorStatus = {
  ...live,
  phase: { kind: 'metro-stopped', runName: 'universal-app-ios', unsaved: true },
};

// A stand-in for the device chrome the Server draws from Xcode, whose artwork is never committed: a plain grey phone body. Its screen numbers are the public iPhone 17 Pro point sizes, not artwork.
const placeholderBody =
  "<svg xmlns='http://www.w3.org/2000/svg' width='454' height='908'><rect x='9' y='0' width='436' height='908' rx='80' fill='#555'/></svg>";

export const placeholderSkin: SimulatorSkin = {
  image: `data:image/svg+xml;utf8,${encodeURIComponent(placeholderBody)}`,
  width: 454,
  height: 908,
  screen: { x: 26, y: 17, width: 402, height: 874, cornerRadius: 63 },
};

// A stand-in for an iPad chrome, sized to the public 13-inch tablet proportions.
const placeholderTabletBody =
  "<svg xmlns='http://www.w3.org/2000/svg' width='1134' height='1477'><rect x='0' y='0' width='1134' height='1477' rx='56' fill='#555'/></svg>";

export const placeholderTabletSkin: SimulatorSkin = {
  image: `data:image/svg+xml;utf8,${encodeURIComponent(placeholderTabletBody)}`,
  width: 1134,
  height: 1477,
  screen: { x: 51, y: 50.5, width: 1032, height: 1376, cornerRadius: 18 },
};
