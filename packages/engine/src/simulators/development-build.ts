import type { SimulatorPhase } from '@repo/contracts';
import type { RunCheckout } from '../runs';
import { playApp } from './play-app';
import {
  developmentTarget,
  type DevelopmentTarget,
  type DeviceOwners,
} from './play-choice';
import type { BuildOnDevice, PlayPorts } from './play-ports';
import type { CheckoutApp, SimulatorsInput } from './simulator-ports';
import { startApp, StartFailure } from './simulator-start';
import {
  checkoutKey,
  type CheckoutSimulator,
  isShowing,
  type Opening,
  type OpenRequest,
  type PlayRequest,
  takenDevice,
} from './simulator-state';

// What opening a development build needs of the Simulators: their state, who holds each device, and how to draw and start.
export interface BuildSurface {
  input: SimulatorsInput;
  owners: DeviceOwners;
  checkouts: Map<string, CheckoutSimulator>;
  show: (
    checkout: RunCheckout,
    state: CheckoutSimulator,
    phase: SimulatorPhase,
  ) => string | undefined;
  start: (
    checkout: RunCheckout,
    state: CheckoutSimulator,
    opening: Opening,
  ) => Promise<string | undefined>;
}

interface BuildOpening {
  checkout: RunCheckout;
  state: CheckoutSimulator;
  request: PlayRequest & OpenRequest;
  targets: NonNullable<CheckoutApp['targets']>;
}

// Whether another Checkout still shows an app on the device, so nothing here may take or overwrite it.
function heldElsewhere(
  { owners, checkouts }: BuildSurface,
  checkout: RunCheckout,
  { udid: device, bundleId }: BuildOnDevice,
): boolean {
  const holder = owners.holder(
    { device, bundleId, checkout: checkoutKey(checkout) },
    (owner) => isShowing(checkouts.get(owner), device),
  );

  return holder !== undefined;
}

/*
 * The Server forgot who opened an app on a device when it restarted, so the store remembers: another Checkout's entry holds the
 * device while that Checkout's Metro still lists the app on it.
 */
async function heldAcrossRestart(
  { input }: BuildSurface,
  play: PlayPorts,
  { checkout, on }: { checkout: RunCheckout; on: BuildOnDevice },
): Promise<boolean> {
  const holder = await play.store.holder(on);

  if (!holder || checkoutKey(holder) === checkoutKey(checkout)) return false;

  const deviceName = (await input.host.list()).find(
    ({ udid }) => udid === on.udid,
  )?.name;

  return deviceName === undefined
    ? false
    : play.holds(holder, { bundleId: on.bundleId, deviceName });
}

async function startDevelopmentBuild(
  surface: BuildSurface,
  { checkout, state, request: { device, generation, rebuild } }: BuildOpening,
  { target, servingPort }: DevelopmentTarget,
): Promise<string | undefined> {
  const { play } = surface.input;

  if (!play) return;

  const { signal } = state.cancel;
  const on = { udid: device, bundleId: target.bundleId };

  const held =
    heldElsewhere(surface, checkout, on) ||
    (await heldAcrossRestart(surface, play, { checkout, on }));

  if (signal.aborted) return;

  if (held || heldElsewhere(surface, checkout, on))
    return surface.show(checkout, state, takenDevice);

  surface.owners.claim(device, target.bundleId, checkoutKey(checkout));

  return surface.start(checkout, state, {
    device,
    generation,
    runName: target.run.name,
    open: async (progress) => {
      if (!progress.connection) progress.began('boot');

      try {
        await play.store.claim(on, checkout);
        signal.throwIfAborted();
      } catch (error) {
        throw new StartFailure('boot', error);
      }

      return playApp(
        { ports: play, devices: surface.input },
        {
          device,
          target,
          checkout,
          rebuild,
          servingPort,
          signal,
        },
        progress,
      );
    },
  });
}

export async function openDevelopmentBuild(
  surface: BuildSurface,
  opening: BuildOpening,
): Promise<string | undefined> {
  const { checkout, state, targets, request } = opening;
  const { device, generation, play } = request;

  const chosen = await developmentTarget(
    targets,
    { chosen: request.candidateId ?? (play ? state.candidateId : null), play },
    async (target) => surface.input.play?.runs.existing(checkout, target),
  );

  if (state.generation !== generation) return;

  if (chosen) {
    state.candidateId = chosen.target.id;

    return startDevelopmentBuild(surface, opening, chosen);
  }

  state.candidateId = null;
  state.build = null;

  return surface.start(checkout, state, {
    device,
    generation,
    runName: null,
    open: (progress) => startApp(surface.input, { device }, progress),
  });
}
