import type { SimulatorPhase, SimulatorStatus } from '@repo/contracts';
import { expect, it } from 'vitest';
import { beganOpening, readinessOf } from './simulator-readiness';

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

const starting: SimulatorPhase = { kind: 'starting', steps: [] };

it('tells when a device begins to open, so the Simulator can show', () => {
  for (const previous of [undefined, null, { kind: 'live' } as const])
    expect(beganOpening(previous, starting)).toBe(true);
});

it('does not tell again as the same opening moves through its steps', () => {
  expect(beganOpening(starting, { ...starting, steps: [] })).toBe(false);
});

const waiting: SimulatorPhase = {
  kind: 'waiting',
  held: 3,
  cap: 3,
  refusedAt: 0,
};

it('tells once when a device waits at the cap and then starts', () => {
  expect(beganOpening(null, waiting)).toBe(true);
  expect(beganOpening(waiting, starting)).toBe(false);
});

it('does not tell for a device that is already live or reconnecting', () => {
  expect(beganOpening(null, { kind: 'live' })).toBe(false);
  expect(beganOpening(null, { kind: 'reconnecting', attempts: 1 })).toBe(false);
});
