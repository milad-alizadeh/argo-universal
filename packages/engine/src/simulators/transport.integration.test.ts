import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { createFakeSimulators, ipad, iphone } from '#mocks/fake-simulators';
import { createFakeTerminals } from '#mocks/fake-terminals';

const web = { name: 'web', command: 'pnpm dev', ready: { pattern: 'Local:' } };

async function start() {
  const fake = createFakeSimulators([iphone, ipad]);
  const terminals = createFakeTerminals();

  const { caller } = await startAcpEngine({
    steps: [],
    terminalSpawner: terminals.spawn,
    simulatorPorts: fake.input,
  });

  onTestFinished(terminals.end);
  const { sessionId } = await caller.session.new(emptySessionInput);
  const { checkout } = await caller.session.get({ sessionId });
  await mkdir(join(checkout.path, '.argo'), { recursive: true });
  await writeFile(
    join(checkout.path, '.argo', 'run.json'),
    JSON.stringify({ configurations: [web] }),
  );

  return { caller, fake, terminals, sessionId };
}

it('opens a device for the Session, and leaves the Checkout’s Run running when the device shuts down', async () => {
  const { caller, fake, terminals, sessionId } = await start();

  const starting = caller.run.start({ sessionId, name: 'web' });
  const terminal = await terminals.next();
  terminal.print('Local:\r\n');
  await starting;

  await caller.simulator.select({ sessionId, udid: iphone.udid });

  await expect(caller.simulator.status({ sessionId })).resolves.toMatchObject({
    available: true,
    selected: iphone.udid,
    phase: { kind: 'live' },
  });

  await caller.simulator.shutdown({ sessionId, udid: iphone.udid });

  expect(fake.calls).toContain(`shutdown ${iphone.udid}`);

  await expect(caller.run.status({ sessionId })).resolves.toMatchObject({
    configurations: [{ name: 'web', status: 'ready' }],
  });
});

it('refuses the Agent’s tap after a person touches, until the person hands back', async () => {
  const { caller, fake, sessionId } = await start();

  await caller.simulator.select({ sessionId, udid: iphone.udid });

  await expect(
    caller.simulator.tap({ sessionId, x: 0.5, y: 0.5 }),
  ).resolves.toMatchObject({ accepted: true });

  await caller.simulator.touch({ sessionId, x: 0.1, y: 0.1 });

  await expect(
    caller.simulator.tap({ sessionId, x: 0.9, y: 0.9 }),
  ).resolves.toEqual({ accepted: false, control: 'person' });

  await caller.simulator.handBack({ sessionId });

  await expect(
    caller.simulator.swipe({
      sessionId,
      from: { x: 0.5, y: 0.8 },
      to: { x: 0.5, y: 0.2 },
    }),
  ).resolves.toMatchObject({ accepted: true });

  expect(fake.links[0]?.taps).toEqual([
    { x: 0.5, y: 0.5 },
    { x: 0.1, y: 0.1 },
  ]);
});

it('is unavailable for a Session whose Checkout has no app', async () => {
  const { caller, fake, sessionId } = await start();

  fake.app.current = undefined;

  await expect(caller.simulator.status({ sessionId })).resolves.toMatchObject({
    available: false,
  });
});
