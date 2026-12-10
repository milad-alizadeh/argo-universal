import type { AgentAccount } from '@repo/contracts';
import {
  scriptedAccount,
  signedInAs,
} from '@repo/mocks/agent/account-scenario';
import { expect, it, onTestFinished } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { requireScriptedProcessAt } from '#mocks/scripted-agent';

type Host = Awaited<ReturnType<typeof startAcpEngine>>;

const subject = { agent: 'mock' };

const plan = 'Claude Max';

const email = 'you@work.example';

const work = signedInAs(plan, email);

const signedInAccount = {
  agent: 'mock',
  state: 'authenticated',
  account: { label: plan, email: email },
  signOut: true,
  canSwitch: false,
  sharesCliSignIn: true,
  runningSessions: 0,
};

const startSignedIn = (scenario = scriptedAccount(work)): Promise<Host> =>
  startAcpEngine({ ...scenario, steps: [] });

// One Device's `agents.accountChanges` subscription, collected until the test ends.
const watchAccount = async (host: Host): Promise<AgentAccount[]> => {
  const watching = new AbortController();
  onTestFinished(() => watching.abort());
  const seen: AgentAccount[] = [];

  const changes = await host
    .createCaller({ signal: watching.signal })
    .agents.accountChanges(subject);

  void (async (): Promise<void> => {
    for await (const change of changes) seen.push(change);
  })();

  return seen;
};

it('reads the account an Agent reports, with no Session or Project', async () => {
  const host = await startSignedIn();

  expect(await host.caller.agent.getAccount(subject)).toEqual(signedInAccount);
});

it('names no account for an Agent without `auth.status`', async () => {
  const host = await startSignedIn(scriptedAccount(work, { logout: {} }));

  expect(await host.caller.agent.getAccount(subject)).toEqual({
    agent: 'mock',
    signOut: true,
    canSwitch: false,
    sharesCliSignIn: true,
    runningSessions: 0,
  });
});

it('offers no sign-out to an Agent without `auth.logout`', async () => {
  const host = await startSignedIn(scriptedAccount(work, { status: {} }));

  expect(await host.caller.agent.getAccount(subject)).toMatchObject({
    state: 'authenticated',
    signOut: false,
  });
  await expect(host.caller.agent.signOut(subject)).rejects.toThrow(
    'does not support signing out',
  );
});

it('publishes an ACP sign-out to every watching Device', async () => {
  const host = await startSignedIn();
  await host.caller.agent.getAccount(subject);
  const seen = await watchAccount(host);

  await host.caller.agent.signOut(subject);

  const signedOut = {
    agent: 'mock',
    state: 'unauthenticated',
    signOut: true,
    canSwitch: false,
    sharesCliSignIn: true,
    runningSessions: 0,
  };

  await expect.poll(() => seen).toEqual([signedOut]);
  expect(await host.caller.agent.getAccount(subject)).toEqual(signedOut);
});

it('reads the account again after a sign-in from Settings with no Project', async () => {
  const scenario = scriptedAccount({ state: 'unauthenticated' });
  scenario.account.signsInAs = work;
  const host = await startSignedIn(scenario);
  await host.caller.agent.getAccount(subject);
  const seen = await watchAccount(host);
  const owner = { ...subject, projectId: '' };

  expect(await host.caller.agents.authState(owner)).toMatchObject({
    methods: [{ id: 'sign-in', name: 'Sign in' }],
  });
  expect(
    await host.caller.agents.authenticate({ ...owner, methodId: 'sign-in' }),
  ).toEqual({ status: 'ok' });

  await expect.poll(() => seen).toEqual([signedInAccount]);
});

it("follows a connection's `auth/status_update`", async () => {
  const scenario = scriptedAccount(work);
  const host = await startSignedIn(scenario);
  await host.caller.session.new(emptySessionInput);
  await host.caller.agent.getAccount(subject);
  const seen = await watchAccount(host);

  // Signed in elsewhere, which the Session's Agent process notices.
  scenario.account.status = signedInAs('Claude Pro', 'you@home.example');
  await requireScriptedProcessAt(host.agent.processes).send([
    {
      jsonrpc: '2.0',
      method: 'auth/status_update',
      params: scenario.account.status,
    },
  ]);

  await expect
    .poll(() => seen)
    .toMatchObject([{ account: { label: 'Claude Pro' } }]);
});

it('names the account in agent.getUsage', async () => {
  const host = await startSignedIn();
  await host.caller.agent.getAccount(subject);

  expect(await host.caller.agent.getUsage(subject)).toMatchObject([
    { agent: 'mock', account: plan },
  ]);
});
