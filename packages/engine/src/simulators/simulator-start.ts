import type { SimulatorStep, SimulatorStepName } from '@repo/contracts';
import type {
  CheckoutApp,
  DeviceConnection,
  SimulatorsInput,
} from './simulator-ports';

// What starting an app on a device goes through. The native build and Metro steps belong to Play.
export const startSteps = [
  'boot',
  'javascript',
] as const satisfies SimulatorStepName[];

export type StartStep = (typeof startSteps)[number];

const stepState = (
  step: StartStep,
  current: StartStep,
): SimulatorStep['state'] => {
  if (step === current) return 'current';

  return startSteps.indexOf(step) < startSteps.indexOf(current)
    ? 'done'
    : 'waiting';
};

export const stepsAt = (current: StartStep, now: number): SimulatorStep[] =>
  startSteps.map((step) => ({
    step,
    state: stepState(step, current),
    startedAt: step === current ? now : null,
  }));

// A start that stopped at a step, with the reason the step gave.
export class StartFailure extends Error {
  public constructor(
    public readonly step: StartStep,
    cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : String(cause));
  }
}

export const blamedRun = (step: StartStep, app: CheckoutApp): string | null =>
  step === 'javascript' ? (app.metro?.runName ?? null) : null;

export interface DeviceStart {
  device: string;
  app: CheckoutApp;
}

type Devices = Pick<SimulatorsInput, 'host' | 'companions'>;

// Names the step as it begins, and names it again on the failure it ends in.
async function atStep<Done>(
  step: StartStep,
  began: (step: StartStep) => void,
  work: () => Promise<Done>,
): Promise<Done> {
  began(step);

  try {
    return await work();
  } catch (error) {
    throw new StartFailure(step, error);
  }
}

/*
 * Boots the device, links its companion and opens the app, naming each step as it begins. A link left over from a start
 * that failed is closed; the device keeps whatever state it reached.
 */
export async function startApp(
  { host, companions }: Devices,
  { device, app }: DeviceStart,
  began: (step: StartStep) => void,
): Promise<DeviceConnection> {
  const link = await atStep('boot', began, async () => {
    await host.boot(device);

    return companions.connect(device);
  });

  await atStep('javascript', began, () =>
    host.launchApp(device, app.bundleId),
  ).catch((error: unknown) => {
    link.close();
    throw error;
  });

  return link;
}
