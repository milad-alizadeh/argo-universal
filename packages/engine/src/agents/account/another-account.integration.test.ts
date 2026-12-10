import { stat } from 'node:fs/promises';
import { join, sep } from 'node:path';
import {
  scriptedAccount,
  signedInAs,
} from '@repo/mocks/agent/account-scenario';
import { expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { sessionProcessesOf } from '#mocks/scripted-agent';
import { accountDirectoryVariable, vendorRegistryIds } from '../vendor';

const agent = vendorRegistryIds.claude;

const directoryVariable = accountDirectoryVariable(agent) ?? '';

const work = signedInAs('Claude Max', 'you@work.example');

const sessionInput = { ...emptySessionInput, agent };

const accountScenario = { ...scriptedAccount(work), steps: [] };

it('leaves a running Session on its directory when the next process uses another', async () => {
  const host = await startAcpEngine(accountScenario, undefined, agent);
  const first = await host.caller.session.new(sessionInput);
  const running = sessionProcessesOf(host.agent.processes);

  expect(running).toHaveLength(1);
  expect(running[0]?.launch.env[directoryVariable]).toBeUndefined();

  const switched = await host.caller.agent.signInWithAnotherAccount({
    agent,
  });

  await host.caller.session.prompt({
    sessionId: first.sessionId,
    prompt: [{ type: 'text', text: 'Stay on this account' }],
  });
  await host.caller.session.new(sessionInput);

  const sessions = sessionProcessesOf(host.agent.processes);

  const kept = sessions.find(
    (process) => !process.launch.env[directoryVariable],
  );

  const moved = sessions.find(
    (process) => process.launch.env[directoryVariable],
  );

  expect(sessions).toHaveLength(2);
  expect(kept?.terminations).toBe(0);
  expect(moved?.launch.projectId).toBe(sessionInput.projectId);

  const directory = moved?.launch.env[directoryVariable] ?? '';

  expect(
    directory.startsWith(
      join(host.home, 'agents', 'account-homes', agent) + sep,
    ),
  ).toBe(true);
  expect((await stat(directory)).isDirectory()).toBe(true);
  expect(switched).toMatchObject({
    agent,
    canSwitch: true,
    sharesCliSignIn: false,
    state: 'authenticated',
  });
  expect(
    host.agent.processes
      .filter((process) => process.launch.projectId === '')
      .some((process) => process.launch.env[directoryVariable] === directory),
  ).toBe(true);
});

it('refuses an Agent that cannot keep a running Session on its account', async () => {
  const host = await startAcpEngine(accountScenario);
  await host.caller.session.new(emptySessionInput);
  const before = host.agent.processes.map((process) => process.terminations);

  await expect(
    host.caller.agent.signInWithAnotherAccount({ agent: 'mock' }),
  ).rejects.toThrow('cannot sign in with another account');
  expect(host.agent.processes.map((process) => process.terminations)).toEqual(
    before,
  );
});
