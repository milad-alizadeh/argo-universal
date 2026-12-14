import type { SimulatorStatus } from '@repo/contracts';
import type { SessionSimulator } from '#features/sessions';

// A Checkout whose app is open on an iPhone, with the Agent driving.
export const agentDriving: SimulatorStatus = {
  available: true,
  devices: [
    {
      udid: 'iphone-17-pro',
      name: 'iPhone 17 Pro',
      family: 'iphone',
      booted: true,
    },
    {
      udid: 'ipad-pro-13',
      name: 'iPad Pro 13-inch',
      family: 'ipad',
      booted: false,
    },
  ],
  selected: 'iphone-17-pro',
  build: 'installed',
  appRun: null,
  phase: { kind: 'live' },
  control: 'agent',
};

const poolModel = 'iPhone 18 Pro';

// Pool devices: this Checkout's, another Session's, and a spare nobody holds.
export const poolLeases: SimulatorStatus = {
  ...agentDriving,
  devices: [
    {
      udid: 'argo-pool-1',
      name: 'Argo Pool 1',
      modelName: poolModel,
      family: 'iphone',
      booted: true,
      iosVersion: '27.2',
      use: {
        kind: 'leased',
        current: true,
        project: 'argo-universal',
        session: 'Fix onboarding dots',
        checkout: 'calm-river',
      },
    },
    {
      udid: 'argo-pool-2',
      name: 'Argo Pool 2',
      modelName: poolModel,
      family: 'iphone',
      booted: true,
      iosVersion: '27.2',
      use: {
        kind: 'leased',
        current: false,
        project: 'argo-universal',
        session: 'Add Android Maestro flow',
        checkout: 'bold-fern',
      },
    },
    {
      udid: 'argo-pool-3',
      name: 'Argo Pool 3',
      modelName: poolModel,
      family: 'iphone',
      booted: false,
      iosVersion: '27.2',
      use: { kind: 'spare' },
    },
  ],
  selected: 'argo-pool-1',
};

const noop = (): void => {};

// This Checkout's pool device, live in the Simulator view, as the Workbench lists it.
export const leasedSimulator: SessionSimulator = {
  status: poolLeases,
  onOpen: noop,
  onStart: noop,
  onSelect: noop,
  onPlay: noop,
  onShutdown: noop,
  onTakeControl: noop,
  onHandBack: noop,
  onType: noop,
  onHome: noop,
  onOpenTerminal: noop,
  onReconnect: noop,
  onShow: noop,
  renderScreen: () => null,
};
