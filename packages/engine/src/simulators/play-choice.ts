import type { AppCandidate, SimulatorPhase } from '@repo/contracts';
import type { PlayTarget } from './play-ports';
import type { CheckoutApp } from './simulator-ports';

export type Targets = NonNullable<CheckoutApp['targets']>;

export interface Picked {
  target: PlayTarget;
  ready: boolean;
}

/*
 * The app to open: the one chosen, else the only one found. A lone command not yet saved is asked about, unless Play was
 * pressed, since pressing Play is the person's say.
 */
export function pickTarget(
  targets: Targets,
  { chosen, play }: { chosen: string | null | undefined; play: boolean },
): Picked | undefined {
  const named = targets.find(({ target }) => target.id === chosen);

  if (named) return named;

  const [only] = targets;

  return targets.length === 1 && only && (only.target.run.saved || play)
    ? only
    : void 0;
}

// What the chooser lists: where each came from, never the command or paths of the Server Device.
export const candidatesOf = (targets: Targets): AppCandidate[] =>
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
  const picked = pickTarget(targets, request);

  if (!picked)
    return { show: { kind: 'choose', candidates: candidatesOf(targets) } };

  if (!picked.ready && !request.play)
    return {
      show: { kind: 'metro-stopped', runName: picked.target.run.name },
    };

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
