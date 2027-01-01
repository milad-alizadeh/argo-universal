import type { SimulatorControl } from '@repo/contracts';
import type { simulatorOperations } from '@repo/contracts/operations';
import { TRPCError } from '@trpc/server';
import type { Runs } from '../runs';
import type { SimulatorBackends } from '../simulators';
import type { OperationImplementations } from './operations';

type SimulatorImplementations = Pick<
  OperationImplementations,
  keyof typeof simulatorOperations
>;

type SimulatorSources = {
  runs: { sessions: Pick<Runs['sessions'], 'checkout'> };
  simulators: SimulatorBackends;
};

// Taps, swipes and live touches as one actor makes them. An Agent's are refused while a person holds input; a person's take it.
export function createSimulatorInput(
  { runs, simulators }: SimulatorSources,
  actor: SimulatorControl,
): Pick<
  SimulatorImplementations,
  | 'simulator.tap'
  | 'simulator.swipe'
  | 'simulator.touch'
  | 'simulator.type'
  | 'simulator.home'
> {
  return {
    'simulator.tap': ({ sessionId, x, y }) =>
      simulators.tap(runs.sessions.checkout(sessionId), { x, y }, actor),
    'simulator.swipe': ({ sessionId, ...swipe }) =>
      simulators.swipe(runs.sessions.checkout(sessionId), swipe, actor),
    'simulator.touch': ({ sessionId, phase, x, y }) =>
      simulators.act(runs.sessions.checkout(sessionId), actor, (link) =>
        link.touch(phase, { x, y }),
      ),
    'simulator.type': ({ sessionId, text }) =>
      simulators.type(runs.sessions.checkout(sessionId), text, actor),
    'simulator.home': ({ sessionId }) =>
      simulators.act(runs.sessions.checkout(sessionId), actor, (link) =>
        link.home(),
      ),
  };
}

export function createSimulatorOperations(
  sources: SimulatorSources,
): SimulatorImplementations {
  const { runs, simulators } = sources;

  return {
    ...createSimulatorInput(sources, 'agent'),
    'simulator.lease': ({ sessionId }) =>
      simulators.leases.lease(runs.sessions.checkout(sessionId)),
    'simulator.useBackend': async ({ sessionId, backend }) => {
      await simulators.useBackend(runs.sessions.checkout(sessionId), backend);

      return {};
    },
    'simulator.status': ({ sessionId }) =>
      simulators.status(runs.sessions.checkout(sessionId)),
    'simulator.select': async ({ sessionId, udid }) => {
      await simulators.select(runs.sessions.checkout(sessionId), { udid });

      return {};
    },
    'simulator.play': async ({ sessionId, udid, candidateId }) => {
      const failure = await simulators.play(runs.sessions.checkout(sessionId), {
        udid,
        candidateId,
      });

      if (failure !== undefined)
        throw new TRPCError({ code: 'CONFLICT', message: failure });

      return {};
    },
    'simulator.rebuildNative': async ({ sessionId }) => {
      await simulators.rebuildNative(runs.sessions.checkout(sessionId));

      return {};
    },
    'simulator.shutdown': async ({ sessionId, udid }) => {
      await simulators.shutdown(runs.sessions.checkout(sessionId), udid);

      return {};
    },
    'simulator.takeControl': async ({ sessionId }) => {
      simulators.takeControl(runs.sessions.checkout(sessionId));

      return {};
    },
    'simulator.handBack': async ({ sessionId }) => {
      simulators.handBack(runs.sessions.checkout(sessionId));

      return {};
    },
  };
}
