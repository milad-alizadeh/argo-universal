import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SessionSnapshot } from '@repo/contracts';
import {
  scriptedAccount,
  signedInAs,
} from '@repo/mocks/agent/account-scenario';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { plain } from '#mocks/plain-feed';
import { vendorRegistryIds } from '../../agents';

const agent = vendorRegistryIds.claude;

const sessionInput = { ...emptySessionInput, agent };

const accountScenario = {
  ...scriptedAccount(signedInAs('Claude Max', 'you@work.example')),
  steps: [],
};

type AcpHost = Awaited<ReturnType<typeof startAcpEngine>>;

type Account = { id: string; email: string; organization: string };

const company: Account = {
  id: 'company-account',
  email: 'you@work.example',
  organization: 'Company',
};

const personal: Account = {
  id: 'personal-account',
  email: 'you@home.example',
  organization: 'Personal',
};

let userHome = '';

beforeEach(async () => {
  userHome = await mkdtemp(join(tmpdir(), 'argo-user-home-'));
  vi.stubEnv('HOME', userHome);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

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

// Signs the Agent in to another account, as its sign-in would leave the new account directory.
const switchTo = async (host: AcpHost, account: Account): Promise<void> => {
  await host.caller.agent.signInWithAnotherAccount({ agent });

  const current = await readFile(
    join(host.home, 'agents', 'account-homes', agent, 'current'),
    'utf8',
  );

  await signedInTo(current.trim(), account);
};

type Watched = { first: SessionSnapshot; earlier: SessionSnapshot['account'] };

// Reads the Session's published snapshots: the first, then signs in with another account and waits for one that names an account.
const watchSwitch = async (
  host: AcpHost,
  sessionId: string,
): Promise<Watched> => {
  const events = await plain(
    host.caller.feed.subscribe({ sessionId, after: null }),
  );

  let first: SessionSnapshot | undefined;

  for await (const event of events) {
    if (event.type !== 'snapshot') continue;

    if (first && event.snapshot.account)
      return { first, earlier: event.snapshot.account };

    if (first) continue;
    first = event.snapshot;
    await switchTo(host, personal);
  }

  throw new Error('The snapshot stream ended before it named an account');
};

it('shows the account a Session stays on once the Agent signs in to another, and none on a new Session', async () => {
  const host = await startAcpEngine(accountScenario, undefined, agent);
  await signedInTo(userHome, company);
  const before = await host.caller.session.new(sessionInput);
  await waitForAcpSessionIdle(host, before.sessionId);

  const { first, earlier } = await watchSwitch(host, before.sessionId);

  const after = await host.caller.session.new(sessionInput);
  await waitForAcpSessionIdle(host, after.sessionId);

  const chip = { name: 'you@work.example (Company)' };

  expect({
    first: first.account,
    earlier,
    before: (await host.caller.session.get(before)).account,
    after: (await host.caller.session.get(after)).account,
  }).toEqual({
    first: undefined,
    earlier: chip,
    before: chip,
    after: undefined,
  });
});
