import type { RunStatusResult } from '@repo/contracts';
import type { RunCheckout } from '../runs';
import { readRunFile } from '../runs/run-file';
import {
  expoApps,
  expoTargets,
  type ExpoApp,
  type Found,
} from './expo-targets';
import type { CheckoutApp, CheckoutApps } from './simulator-ports';

interface RunsView {
  view: { status: (checkout: RunCheckout) => Promise<RunStatusResult> };
}

// A Checkout whose `.argo/run.json` is missing or wrong has no Run Configurations to prefer.
const emptyFile = { configurations: [], groups: {} };

const fileOf = (checkoutPath: string): ReturnType<typeof readRunFile> =>
  readRunFile(checkoutPath).catch(() => emptyFile);

// The Metro Run that leads the Simulator toggle: the best target's, when it is a saved Run Configuration.
const leadingRun = ([first]: Found[]): CheckoutApp['metro'] =>
  first?.target.run.saved
    ? { runName: first.target.run.name, ready: first.ready }
    : undefined;

/*
 * The app a Checkout can open in a Simulator, found read-only: an Expo app's bundle id in its app.json. A development build
 * leads to the Run that starts Metro and lists the ways Play can open it, explicit Run Configurations first; any other is an
 * installed standalone build. Bare React Native is Play's to discover.
 */
export class CheckoutAppFinder implements CheckoutApps {
  public constructor(private readonly runs: RunsView) {}

  public async find(checkout: RunCheckout): Promise<CheckoutApp | undefined> {
    const apps = await expoApps(checkout.checkoutPath);
    const [app] = apps;

    if (!app) return undefined;

    if (!apps.some(({ devClient }) => devClient))
      return { bundleId: app.bundleId, build: 'installed' };

    const status = await this.runs.view.status(checkout);

    return this.developmentBuild(checkout, apps, status);
  }

  private async developmentBuild(
    { checkoutPath }: RunCheckout,
    apps: ExpoApp[],
    status: RunStatusResult,
  ): Promise<CheckoutApp | undefined> {
    const targets = expoTargets({
      checkoutPath,
      apps,
      file: await fileOf(checkoutPath),
      rows: status.configurations,
    });

    const bundleId = targets[0]?.target.bundleId ?? apps[0]?.bundleId;

    if (bundleId === undefined) return undefined;

    return {
      bundleId,
      build: 'metro',
      metro: leadingRun(targets),
      targets,
    };
  }
}
