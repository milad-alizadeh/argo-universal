import type { AppCandidate, SimulatorPhase } from '@repo/contracts';
import type { PlayTarget } from './play-ports';
import type { CheckoutApp } from './simulator-ports';

export type Targets = NonNullable<CheckoutApp['targets']>;

interface Picked {
  target: PlayTarget;
  ready: boolean;
}

// An explicit choice wins. A single compatible target needs no chooser.
function pickTarget(
  targets: Targets,
  chosen: string | null | undefined,
): Picked | undefined {
  return (
    targets.find(({ target }) => target.id === chosen) ??
    (targets.length === 1 ? targets[0] : undefined)
  );
}

const candidatesOf = (targets: Targets): AppCandidate[] =>
  targets.map(({ target: { id, label, kind, source, detail } }) => ({
    id,
    label,
    kind,
    source,
    detail,
  }));

// Either a phase to show instead of starting, or the app to start.
export type Decision = { show: SimulatorPhase } | { target: PlayTarget };

/*
 * What a request to open the app comes to: the chooser when more than one way was found, the Run's Play when the toggle meets
 * a Metro that is stopped, else the app to start.
 */
export function decideTarget(
  targets: Targets,
  request: { chosen: string | null | undefined; play: boolean },
): Decision {
  const picked = pickTarget(targets, request.chosen);

  if (!picked)
    return { show: { kind: 'choose', candidates: candidatesOf(targets) } };

  if (!picked.ready && !request.play) {
    const show: Extract<SimulatorPhase, { kind: 'metro-stopped' }> = {
      kind: 'metro-stopped',
      runName: picked.target.run.name,
    };

    if (!picked.target.run.saved) show.unsaved = true;

    return { show };
  }

  return { target: picked.target };
}

const ownerKey = (device: string, bundleId: string): string =>
  JSON.stringify([device, bundleId]);

/*
 * Which Checkout last opened an app on a device, so another never takes or overwrites it while it still shows there. A Checkout
 * that moved to another device, shut the device down or failed no longer holds it.
 */
export class DeviceOwners {
  private readonly owners = new Map<string, string>();

  public claim(device: string, bundleId: string, checkout: string): void {
    this.owners.set(ownerKey(device, bundleId), checkout);
  }

  public holder(
    request: { device: string; bundleId: string; checkout: string },
    showing: (owner: string) => boolean,
  ): string | undefined {
    const owner = this.owners.get(ownerKey(request.device, request.bundleId));

    return owner !== undefined && owner !== request.checkout && showing(owner)
      ? owner
      : void 0;
  }
}
