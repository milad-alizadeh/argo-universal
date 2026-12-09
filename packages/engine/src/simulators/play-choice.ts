import type { SimulatorStatus } from '@repo/contracts';
import type { PlayTarget } from './play-ports';
import type { CheckoutApp } from './simulator-ports';

type Targets = NonNullable<CheckoutApp['targets']>;

// Reuse a live Run when it identifies one app. Otherwise open the sole eligible app, if there is one.
function targetFor(
  targets: Targets,
  { chosen, play }: { chosen?: string | null; play: boolean },
): PlayTarget | undefined {
  if (chosen) return targets.find(({ target }) => target.id === chosen)?.target;

  const eligible = play
    ? targets
    : targets.filter(({ target }) => target.run.saved);

  const active = eligible.filter(({ ready, starting }) => ready || starting);
  const ordered = active.length > 0 ? active : eligible;
  const first = ordered[0];

  if (
    !first ||
    ordered.some(({ target }) => target.bundleId !== first.target.bundleId)
  )
    return undefined;

  return (ordered.find(({ ready }) => ready) ?? first).target;
}

export interface DevelopmentTarget {
  target: PlayTarget;
  servingPort?: number;
}

export async function developmentTarget(
  targets: Targets,
  options: { chosen?: string | null; play: boolean },
  findPort: (target: PlayTarget) => Promise<number | undefined>,
): Promise<DevelopmentTarget | undefined> {
  const target = targetFor(targets, options);

  if (target) return { target };

  if (
    options.play ||
    targets.some(({ target: candidate }) => candidate.run.saved)
  )
    return undefined;

  const inferred = targetFor(targets, { play: true });

  if (inferred?.kind !== 'expo') return undefined;

  const servingPort = await findPort(inferred);

  return servingPort === undefined
    ? undefined
    : { target: inferred, servingPort };
}

export function appRunsOf(
  targets: Targets | undefined,
): SimulatorStatus['appRuns'] {
  const runs = targets?.flatMap(({ target }) =>
    target.run.saved ? [{ name: target.run.name, candidateId: target.id }] : [],
  );

  return runs && runs.length > 1 ? runs : undefined;
}

// The Run whose Play opens the app: the target last played, else the Run that starts Metro.
export const appRunOf = (
  app: CheckoutApp | undefined,
  candidateId: string | null,
): string | null =>
  app?.targets?.find(({ target }) => target.id === candidateId)?.target.run
    .name ??
  app?.metro?.runName ??
  null;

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
