import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { RequestError } from '@agentclientprotocol/sdk/unstable';
import { session, turn } from '@repo/db/schema';
import {
  scriptedAccount,
  signedInAs,
} from '@repo/mocks/agent/account-scenario';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { installedAgentsOf, requireInstalled } from '#mocks/installed-agents';
import { plain } from '#mocks/plain-feed';
import { sessionProcessesOf } from '#mocks/scripted-agent';
import { accountDirectoryVariable, vendorRegistryIds } from '../vendor';

const agent = vendorRegistryIds.claude;

const directoryVariable = accountDirectoryVariable(agent) ?? '';

const work = signedInAs('Claude Max', 'you@work.example');

const sessionInput = { ...emptySessionInput, agent };

const accountScenario = { ...scriptedAccount(work), steps: [] };

let userHome = '';

beforeEach(async () => {
  userHome = await mkdtemp(join(tmpdir(), 'argo-user-home-'));
  vi.stubEnv('HOME', userHome);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const currentDirectory = async (home: string): Promise<string> =>
  (
    await readFile(
      join(home, 'agents', 'account-homes', agent, 'current'),
      'utf8',
    )
  ).trim();

type AcpHost = Awaited<ReturnType<typeof startAcpEngine>>;

const turnError = (host: AcpHost, sessionId: string): string =>
  host.database
    .select({ error: turn.error })
    .from(turn)
    .where(eq(turn.sessionId, sessionId))
    .all()
    .map((row) => JSON.stringify(row.error))
    .join('\n');

const signedInTo = (directory: string, account: Account): Promise<void> =>
  writeFile(
    join(directory, '.claude.json'),
    JSON.stringify({
      oauthAccount: {
        accountUuid: account.id,
        emailAddress: account.email,
        organizationName: account.organization,
      },
    }),
  );

type Account = { id: string; email: string; organization: string };

const personal: Account = {
  id: 'personal-account',
  email: 'you@home.example',
  organization: 'Personal',
};

const company: Account = {
  id: 'company-account',
  email: 'you@work.example',
  organization: 'Company',
};

// Signs the Agent in to another account, as its sign-in would leave the new account directory.
const switchTo = async (host: AcpHost, account: Account): Promise<string> => {
  await host.caller.agent.signInWithAnotherAccount({ agent });
  const directory = await currentDirectory(host.home);
  await signedInTo(directory, account);

  return directory;
};

const transcriptsOf = (directory: string): Promise<string[]> =>
  readdir(join(directory, 'projects'), { recursive: true });

it('reopens a Session on the account it started on after the Agent signs in to another', async () => {
  const host = await startAcpEngine(accountScenario, undefined, agent);

  const first = await host.caller.session.new({
    ...sessionInput,
    prompt: [{ type: 'text', text: 'First' }],
  });

  await waitForAcpSessionIdle(host, first.sessionId);
  const started = sessionProcessesOf(host.agent.processes)[0];

  await switchTo(host, personal);

  const events = await plain(
    host.caller.feed.subscribe({ ...first, after: null }),
  );

  started?.exited.resolve();

  for await (const event of events) if (event.type === 'closed') break;
  await host.caller.session.prompt({
    sessionId: first.sessionId,
    prompt: [{ type: 'text', text: 'Stay on this account' }],
  });
  await waitForAcpSessionIdle(host, first.sessionId);

  const reopened = sessionProcessesOf(host.agent.processes).at(-1);

  expect(reopened).not.toBe(started);
  expect(reopened?.launch.env[directoryVariable]).toBeUndefined();
});

it('reuses the transcripts of an account the Agent signs in to again', async () => {
  const host = await startAcpEngine(accountScenario, undefined, agent);
  const first = await switchTo(host, personal);
  await host.caller.session.new(sessionInput);
  await mkdir(join(first, 'projects', 'checkout'), { recursive: true });
  await writeFile(join(first, 'projects', 'checkout', 'mine.jsonl'), '{}\n');

  const again = await switchTo(host, personal);
  await host.caller.session.new(sessionInput);
  const other = await switchTo(host, company);
  await host.caller.session.new(sessionInput);

  expect({
    again: await transcriptsOf(again),
    other: await transcriptsOf(other),
  }).toEqual({
    again: ['checkout', join('checkout', 'mine.jsonl')],
    other: [],
  });
});

// The error claude-agent-acp ends a Turn with once the account's 5-hour window is spent.
const fiveHourSpent = new RequestError(-32003, "You've hit your 5-hour limit", {
  errorKind: 'rate_limit',
  rateLimit: { status: 'rejected', rateLimitType: 'five_hour', utilization: 1 },
});

it("names both accounts when a Session's own account refuses a Turn after a switch", async () => {
  const host = await startAcpEngine(
    {
      ...accountScenario,
      responses: { 'session/prompt': [{ error: fiveHourSpent }] },
    },
    undefined,
    agent,
  );

  await signedInTo(userHome, company);
  const { sessionId } = await host.caller.session.new(sessionInput);
  await switchTo(host, personal);

  await host.caller.session.prompt({
    sessionId,
    prompt: [{ type: 'text', text: 'Continue' }],
  });

  await expect
    .poll(() => turnError(host, sessionId))
    .toContain(
      'This Session stays on the account it started on, you@work.example (Company). The Agent is now signed in to you@home.example (Personal)',
    );
});

it("keeps a refused Turn on an earlier account out of the current account's Usage limits", async () => {
  const host = await startAcpEngine(
    {
      ...accountScenario,
      responses: {
        'session/prompt': [{ prompt: 'Refused', error: fiveHourSpent }],
      },
    },
    undefined,
    agent,
  );

  const first = await host.caller.session.new({
    ...sessionInput,
    prompt: [{ type: 'text', text: 'First' }],
  });

  await waitForAcpSessionIdle(host, first.sessionId);
  const started = sessionProcessesOf(host.agent.processes)[0];
  await switchTo(host, personal);

  const events = await plain(
    host.caller.feed.subscribe({ ...first, after: null }),
  );

  started?.exited.resolve();

  for await (const event of events) if (event.type === 'closed') break;
  await host.caller.session.prompt({
    sessionId: first.sessionId,
    prompt: [{ type: 'text', text: 'Refused' }],
  });
  await expect.poll(() => turnError(host, first.sessionId)).toContain('5-hour');

  expect(await host.caller.agents.usageLimits({ agent })).toEqual({
    limits: [],
  });
});

it('reopens a Session on the newer sign-in when the Agent signs in to its account again', async () => {
  const host = await startAcpEngine(accountScenario, undefined, agent);
  await switchTo(host, personal);

  const first = await host.caller.session.new({
    ...sessionInput,
    prompt: [{ type: 'text', text: 'First' }],
  });

  await waitForAcpSessionIdle(host, first.sessionId);
  const started = sessionProcessesOf(host.agent.processes).at(-1);
  const again = await switchTo(host, personal);

  const events = await plain(
    host.caller.feed.subscribe({ ...first, after: null }),
  );

  started?.exited.resolve();

  for await (const event of events) if (event.type === 'closed') break;
  await host.caller.session.prompt({
    sessionId: first.sessionId,
    prompt: [{ type: 'text', text: 'Same account' }],
  });
  await waitForAcpSessionIdle(host, first.sessionId);

  expect(
    sessionProcessesOf(host.agent.processes).at(-1)?.launch.env[
      directoryVariable
    ],
  ).toBe(again);
});

// Ends the Session's process, then prompts it, so the next process loads its transcript.
const reopen = async (host: AcpHost, sessionId: string): Promise<void> => {
  const events = await plain(
    host.caller.feed.subscribe({ sessionId, after: null }),
  );

  sessionProcessesOf(host.agent.processes).at(-1)?.exited.resolve();

  for await (const event of events) if (event.type === 'closed') break;
  await host.caller.session.prompt({
    sessionId,
    prompt: [{ type: 'text', text: 'Continue' }],
  });
  await waitForAcpSessionIdle(host, sessionId);
};

const reopenedDirectory = (host: AcpHost): string | undefined =>
  sessionProcessesOf(host.agent.processes).at(-1)?.launch.env[
    directoryVariable
  ];

// A Session that ran on the Agent's own default directory, with the transcript and subagents Claude Code left there.
const sessionOnDefault = async (
  host: AcpHost,
  owner: Account,
): Promise<{ sessionId: string; transcript: string; files: string[] }> => {
  await signedInTo(userHome, company);

  const { sessionId } = await host.caller.session.new({
    ...sessionInput,
    prompt: [{ type: 'text', text: 'First' }],
  });

  await waitForAcpSessionIdle(host, sessionId);

  const transcript =
    host.database
      .select({ id: session.vendorSessionId })
      .from(session)
      .where(eq(session.id, sessionId))
      .get()?.id ?? '';

  const project = join(userHome, '.claude', 'projects', 'checkout');
  await mkdir(join(project, transcript), { recursive: true });
  await writeFile(
    join(project, `${transcript}.jsonl`),
    `${JSON.stringify({ type: 'session-owner', accountUuid: owner.id })}\n`,
  );
  await writeFile(join(project, transcript, 'subagent.jsonl'), '{}\n');
  await writeFile(join(project, 'other.jsonl'), '{}\n');

  return {
    sessionId,
    transcript,
    files: [
      'checkout',
      join('checkout', transcript),
      join('checkout', transcript, 'subagent.jsonl'),
      join('checkout', `${transcript}.jsonl`),
    ],
  };
};

it("brings a default directory's transcript to a newer sign-in to its account", async () => {
  const host = await startAcpEngine(accountScenario, undefined, agent);
  const { sessionId, files } = await sessionOnDefault(host, company);
  const again = await switchTo(host, company);

  await reopen(host, sessionId);

  expect({
    directory: reopenedDirectory(host),
    transcripts: (await transcriptsOf(again)).toSorted(),
  }).toEqual({ directory: again, transcripts: files.toSorted() });
});

it.each([
  { signedIn: 'its account', account: company, moves: true },
  { signedIn: 'another account', account: personal, moves: false },
])(
  'finds the default directory of a Session made before Sessions kept their account, after signing in to $signedIn',
  async ({ account, moves }) => {
    const host = await startAcpEngine(accountScenario, undefined, agent);
    const { transcript } = await sessionOnDefault(host, company);
    const directory = await switchTo(host, account);

    const launch = await installedAgentsOf(host).launch(
      requireInstalled(host, agent),
      sessionInput.projectId,
      { signal: new AbortController().signal, account: { transcript } },
    );

    expect(launch.accountHome).toBe(moves ? directory : 'default');
  },
);

it("leaves another account's transcript in the default directory, and its Session on it", async () => {
  const host = await startAcpEngine(accountScenario, undefined, agent);
  const { sessionId } = await sessionOnDefault(host, personal);
  await switchTo(host, company);

  await reopen(host, sessionId);

  expect(reopenedDirectory(host)).toBeUndefined();
});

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
