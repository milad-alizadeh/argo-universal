import type { SimulatorStatus } from '@repo/contracts';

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
