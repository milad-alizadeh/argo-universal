import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { FakePeach } from '#mocks/fake-peach';
import { expoTarget } from '#mocks/fake-play';
import { createFakeSimulators, expoApp, iphone } from '#mocks/fake-simulators';
import { SimulatorBackends } from '../simulators';
import { createSimulatorOperations } from './simulators';

const checkout = { projectId: 'project', checkoutPath: '/checkout' };

it('reports a failed Metro start to the Play caller and records the failure for the pane', async () => {
  const fake = createFakeSimulators([iphone], expoApp(true, [expoTarget]));
  const home = await mkdtemp(join(tmpdir(), 'argo-operations-'));

  onTestFinished(() => rm(home, { recursive: true, force: true }));

  const simulators = new SimulatorBackends({
    home,
    apple: fake.input,
    peach: new FakePeach().cli,
  });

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
