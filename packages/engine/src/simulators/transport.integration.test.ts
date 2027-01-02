import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  type SimulatorBackendParams,
  SimulatorInputResult,
  type SimulatorSwipeParams,
  type SimulatorTouchParams,
  type SimulatorTapParams,
} from '@repo/contracts';
import { expect, it, onTestFinished } from 'vitest';
import { z } from 'zod';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { FakePeach } from '#mocks/fake-peach';
import {
  createFakeSimulators,
  type FakeSimulators,
  ipad,
  iphone,
} from '#mocks/fake-simulators';
import { createFakeTerminals } from '#mocks/fake-terminals';

const web = { name: 'web', command: 'pnpm dev', ready: { pattern: 'Local:' } };

const tapOperation = 'simulator.tap';

type Started = {
  caller: Awaited<ReturnType<typeof startAcpEngine>>['caller'];
  fake: FakeSimulators;
  peach: FakePeach;
  terminals: ReturnType<typeof createFakeTerminals>;
  host: Awaited<ReturnType<typeof startAcpEngine>>;
  sessionId: string;
};

async function start(): Promise<Started> {
  const fake = createFakeSimulators([iphone, ipad]);
  const peach = new FakePeach();
  const terminals = createFakeTerminals();

  const host = await startAcpEngine({
    steps: [],
    terminalSpawner: terminals.spawn,
    simulatorPorts: { ...fake.input, peach: peach.cli },
  });

  const { caller } = host;

  onTestFinished(terminals.end);
  const { sessionId } = await caller.session.new(emptySessionInput);
  const { checkout } = await caller.session.get({ sessionId });
  await mkdir(join(checkout.path, '.argo'), { recursive: true });
  await writeFile(
    join(checkout.path, '.argo', 'run.json'),
    JSON.stringify({ configurations: [web] }),
  );

  return { caller, fake, peach, terminals, host, sessionId };
}

// The Server's answer to an Agent's call: a result, or a refusal's message.
const AgentAnswer = z.union([
  z.object({
    result: z.object({ data: z.object({ result: SimulatorInputResult }) }),
  }),
  z.object({ error: z.object({ message: z.string() }) }),
]);

type AgentAnswer = z.infer<typeof AgentAnswer>;

// The Agent's call: an Operation run with the user token, as the CLI does, which is never the App's.
async function agentCall(
  host: { url: string; home: string },
  id:
    | 'simulator.tap'
    | 'simulator.swipe'
    | 'simulator.touch'
    | 'simulator.useBackend',
  params:
    | SimulatorTapParams
    | SimulatorSwipeParams
    | SimulatorTouchParams
    | SimulatorBackendParams,
): Promise<AgentAnswer> {
  const token = (
    await readFile(join(host.home, 'control.token'), 'utf8')
  ).trim();

  const response = await fetch(`${host.url}/trpc/operations.run`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ id, params }),
  });

  return AgentAnswer.parse(await response.json());
}

async function agentRun(
  host: { url: string; home: string },
  id: 'simulator.tap' | 'simulator.swipe',
  params: SimulatorTapParams | SimulatorSwipeParams,
): Promise<SimulatorInputResult> {
  const body = z
    .object({
      result: z.object({ data: z.object({ result: SimulatorInputResult }) }),
    })
    .parse(await agentCall(host, id, params));

  return body.result.data.result;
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
  const { caller, fake, host, sessionId } = await start();

  await caller.simulator.select({ sessionId, udid: iphone.udid });

  await expect(
    agentRun(host, tapOperation, { sessionId, x: 0.5, y: 0.5 }),
  ).resolves.toMatchObject({ accepted: true, control: 'agent' });

  // A tap from the App is a person's.
  await expect(
    caller.simulator.tap({ sessionId, x: 0.1, y: 0.1 }),
  ).resolves.toEqual({ accepted: true, control: 'person' });

  await expect(
    agentRun(host, tapOperation, { sessionId, x: 0.9, y: 0.9 }),
  ).resolves.toEqual({ accepted: false, control: 'person' });

  await caller.simulator.handBack({ sessionId });

  await expect(
    agentRun(host, 'simulator.swipe', {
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

it('passes a person’s finger to the device live, phase by phase, and never an Agent’s', async () => {
  const { caller, fake, host, sessionId } = await start();

  await caller.simulator.select({ sessionId, udid: iphone.udid });

  for (const [phase, y] of [
    ['down', 0.8],
    ['move', 0.6],
    ['move', 0.3],
    ['up', 0.3],
  ] as const)
    await expect(
      caller.simulator.touch({ sessionId, phase, x: 0.5, y }),
    ).resolves.toEqual({ accepted: true, control: 'person' });

  expect(fake.links[0]?.touches).toEqual([
    { phase: 'down', x: 0.5, y: 0.8 },
    { phase: 'move', x: 0.5, y: 0.6 },
    { phase: 'move', x: 0.5, y: 0.3 },
    { phase: 'up', x: 0.5, y: 0.3 },
  ]);

  await expect(
    agentCall(host, 'simulator.touch', {
      sessionId,
      phase: 'down',
      x: 0.5,
      y: 0.5,
    }),
  ).resolves.toMatchObject({
    error: { message: 'Only an App can run simulator.touch' },
  });
});

it('is unavailable for a Session whose Checkout has no app', async () => {
  const { caller, fake, sessionId } = await start();

  fake.app.current = undefined;

  await expect(caller.simulator.status({ sessionId })).resolves.toMatchObject({
    available: false,
  });
});

it('lets only an App choose the backend', async () => {
  const { host, caller, sessionId } = await start();

  await expect(
    agentCall(host, 'simulator.useBackend', { sessionId, backend: 'peach' }),
  ).resolves.toMatchObject({
    error: { message: 'Only an App can run simulator.useBackend' },
  });
  await expect(caller.simulator.status({ sessionId })).resolves.toMatchObject({
    backend: 'apple',
  });
});

it('sends the Agent’s Operations to Peach once the person chose it, and refuses them while the person drives', async () => {
  const { host, caller, fake, peach, sessionId } = await start();

  await caller.simulator.useBackend({ sessionId, backend: 'peach' });
  await caller.simulator.select({ sessionId });

  await expect(
    agentRun(host, tapOperation, { sessionId, x: 0.5, y: 0.25 }),
  ).resolves.toEqual({ accepted: true, control: 'agent' });
  expect(peach.calls).toContain('down 1 0.5,0.25');

  await caller.simulator.takeControl({ sessionId });
  const driven = peach.calls.length;

  await expect(
    agentRun(host, tapOperation, { sessionId, x: 0.5, y: 0.5 }),
  ).resolves.toEqual({ accepted: false, control: 'person' });
  expect(peach.calls).toHaveLength(driven);
  expect(fake.calls.filter((call) => call.startsWith('boot'))).toEqual([]);
});
