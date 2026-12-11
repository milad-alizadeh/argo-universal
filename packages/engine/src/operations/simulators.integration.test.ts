import { expect, it } from 'vitest';
import { expoTarget } from '#mocks/fake-play';
import { createFakeSimulators, expoApp, iphone } from '#mocks/fake-simulators';
import { Simulators } from '../simulators';
import { createSimulatorOperations } from './simulators';

const checkout = { projectId: 'project', checkoutPath: '/checkout' };

it('reports a failed Metro start to the Play caller and records the failure for the pane', async () => {
  const fake = createFakeSimulators([iphone], expoApp(true, [expoTarget]));
  const simulators = new Simulators(fake.input);
  fake.play.metroResult = {
    ready: false,
    name: 'expo',
    status: 'crashed',
    exitCode: 1,
    tail: 'Metro exited before listening.',
  };

  const operations = createSimulatorOperations({
    runs: { sessions: { checkout: () => checkout } },
    simulators,
  });

  await expect(
    operations['simulator.play']({ sessionId: 'session', udid: iphone.udid }),
  ).rejects.toThrow('Metro exited before listening.');
  await expect(simulators.status(checkout)).resolves.toMatchObject({
    phase: { kind: 'failed', step: 'metro', runName: 'expo' },
  });
});
