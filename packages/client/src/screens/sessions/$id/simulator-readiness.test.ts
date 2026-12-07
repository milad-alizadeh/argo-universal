import type { SimulatorStatus } from '@repo/contracts';
import { expect, it } from 'vitest';
import { readinessOf } from './simulator-readiness';

const device = 'D16642CD-6C9A-4B8D-A1C9-92BEFCC4704A';

const live: SimulatorStatus = {
  available: true,
  devices: [],
  selected: device,
  build: 'metro',
  appRun: 'expo',
  phase: { kind: 'live' },
  streaming: true,
  control: 'agent',
};

// The Server's answer while the desktop view showed the device and dropped a person's swipes.
const waitingForOpen: SimulatorStatus = {
  ...live,
  phase: {
    kind: 'failed',
    step: 'javascript',
    reason:
      'Open in “Argo”? is waiting for confirmation in the Simulator. Choose Open to continue.',
    runName: 'expo',
  },
};

const metroStopped: SimulatorStatus = {
  ...live,
  phase: { kind: 'metro-stopped', runName: 'expo' },
};

it('takes a person’s touches whenever the device’s picture streams, whatever the app is doing', () => {
  for (const status of [live, waitingForOpen, metroStopped]) {
    expect(readinessOf(status, status)).toMatchObject({
      frameDevice: device,
      inputReady: true,
    });
  }
});

it('takes no touches while the device sends no picture', () => {
  const notStreaming = { ...metroStopped, streaming: false };

  expect(readinessOf(notStreaming, notStreaming)).toMatchObject({
    frameDevice: null,
    inputReady: false,
  });
});

it('takes no touches while the device reconnects and sends no picture', () => {
  const reconnecting: SimulatorStatus = {
    ...live,
    phase: { kind: 'reconnecting', attempts: 1 },
    streaming: false,
  };

  expect(readinessOf(reconnecting, reconnecting).inputReady).toBe(false);
});

it('takes no touches for another device than the one the App shows', () => {
  expect(readinessOf(live, { ...live, selected: 'other' }).inputReady).toBe(
    false,
  );
});

it('takes no touches until the kept status agrees on who holds control', () => {
  expect(readinessOf(live, { ...live, control: 'person' }).inputReady).toBe(
    false,
  );
});

it('takes no touches before the Server has answered', () => {
  expect(readinessOf(undefined, live).inputReady).toBe(false);
});
