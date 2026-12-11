import type { SimulatorStep, SimulatorStepName } from '@repo/contracts';
import type {
  CheckoutApp,
  DeviceConnection,
  SimulatorsInput,
} from './simulator-ports';

// What opening an installed build goes through. Play's own plan adds the native build and Metro.
const startSteps: SimulatorStepName[] = ['boot', 'javascript'];

export type StartStep = SimulatorStepName;

export interface OpeningProgress {
  connection?: DeviceConnection;
  began: (step: StartStep, plan?: readonly StartStep[]) => void;
  linked: (link: DeviceConnection) => void;
}

export async function openingFailure(
  open: () => Promise<void>,
): Promise<StartFailure | undefined> {
  try {
    await open();

    return undefined;
  } catch (error) {
    if (error instanceof StartFailure) return error;

    throw error;
  }
}

const stepState = (
  plan: readonly StartStep[],
  { step, current }: { step: StartStep; current: StartStep },
): SimulatorStep['state'] => {
  if (step === current) return 'current';

  return plan.indexOf(step) < plan.indexOf(current) ? 'done' : 'waiting';
};

// The plan's steps with the current one running since `now`. A cached or installed build leaves the native build out.
export const stepsAt = (
  current: StartStep,
  now: number,
  plan: readonly StartStep[] = startSteps,
): SimulatorStep[] =>
  plan.map((step) => ({
    step,
    state: stepState(plan, { step, current }),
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

// A failure while Metro starts or the app loads from it is the Run's to explain.
export const blamedRun = (
  step: StartStep,
  runName: string | null,
): string | null =>
  step === 'javascript' || step === 'metro' ? runName : null;

export interface DeviceStart {
  device: string;
  app?: CheckoutApp;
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

// Boots and hands over the device before opening its app.
export async function startApp(
  { host, companions }: Devices,
  { device, app }: DeviceStart,
  { began, linked, connection }: OpeningProgress,
): Promise<void> {
  const plan = app ? startSteps : ['boot' as const];
  const begin = (step: StartStep): void => began(step, plan);

  if (!connection)
    linked(
      await atStep('boot', begin, async () => {
        await host.boot(device);

        return companions.connect(device);
      }),
    );

  if (app)
    await atStep('javascript', begin, () =>
      host.launchApp(device, app.bundleId),
    );
}
