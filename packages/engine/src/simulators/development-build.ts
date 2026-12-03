import type { SimulatorPhase } from '@repo/contracts';
import type { RunCheckout } from '../runs';
import { playApp, type PlayStart } from './play-app';
import { decideTarget, type DeviceOwners, type Targets } from './play-choice';
import type { BuildOnDevice, PlayPorts, PlayTarget } from './play-ports';
import type { SimulatorsInput } from './simulator-ports';
import { StartFailure } from './simulator-start';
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
  ) => void;
  start: (
    checkout: RunCheckout,
    state: CheckoutSimulator,
    opening: Opening,
  ) => Promise<void>;
}

interface BuildOpening {
  checkout: RunCheckout;
  state: CheckoutSimulator;
  targets: Targets;
  request: PlayRequest & OpenRequest;
}

// Whether another Checkout still shows an app on the device, so nothing here may take or overwrite it.
function heldElsewhere(
  { owners, checkouts }: BuildSurface,
  checkout: RunCheckout,
  { device, bundleId }: { device: string; bundleId: string },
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

async function startPlay(
  surface: BuildSurface,
  { checkout, state, request }: Omit<BuildOpening, 'targets'>,
  target: PlayTarget,
): Promise<void> {
  const { play } = surface.input;
  const { device, generation } = request;

  if (!play) return;

  const { signal } = state.cancel;
  const on = { udid: device, bundleId: target.bundleId };
  const ownership = { device, bundleId: target.bundleId };

  if (heldElsewhere(surface, checkout, ownership))
    return surface.show(checkout, state, takenDevice);

  const held = await heldAcrossRestart(surface, play, { checkout, on });

  if (signal.aborted) return;

  if (held || heldElsewhere(surface, checkout, ownership))
    return surface.show(checkout, state, takenDevice);

  surface.owners.claim(device, target.bundleId, checkoutKey(checkout));

  const start: PlayStart = {
    device,
    target,
    checkout,
    rebuild: request.rebuild,
    signal,
  };

  await surface.start(checkout, state, {
    device,
    generation,
    runName: target.run.name,
    open: async (began) => {
      began('boot');
      try {
        await play.store.claim(on, checkout);
        signal.throwIfAborted();
      } catch (error) {
        throw new StartFailure('boot', error);
      }

      return playApp({ ports: play, devices: surface.input }, start, began);
    },
  });
}

/*
 * Opens an Expo development build: asks which app when more than one way was found, leads a stopped Metro to its Run unless
 * Play was pressed, refuses a device whose app another Checkout shows, and otherwise plays the app.
 */
export async function openDevelopmentBuild(
  surface: BuildSurface,
  opening: BuildOpening,
): Promise<void> {
  const { checkout, state, targets, request } = opening;

  const decision = decideTarget(targets, {
    chosen: request.candidateId ?? state.candidateId,
    play: request.play,
  });

  if ('show' in decision) return surface.show(checkout, state, decision.show);

  state.candidateId = decision.target.id;
  await startPlay(surface, opening, decision.target);
}
