import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { startEngineTestHost } from '#mocks/engine';
import { installed } from '#mocks/probe-plugin';

const accountHost = 'api.github.com';

const token = 'fixture-token-7f3a';

// A Plugin that signs in as a kit flow does: adds its Account and keeps the token under the Account's id.
const signsIn = `export async function register(argo) {
  argo.pages.define('/', { load: () => null, render: () => null });
  const id = await argo.accounts.add('${accountHost}', { label: 'octocat' });
  await argo.secrets.set(id, '${token}');
}`;

type Host = Awaited<ReturnType<typeof startEngineTestHost>>;

type SignedIn = {
  host: Host;
  home: string;
  id: string;
};

async function signedIn(): Promise<SignedIn> {
  const { home } = await installed(signsIn, {
    accounts: [{ host: accountHost, page: '/' }],
    capabilities: [{ kind: 'fetch', host: accountHost }],
  });

  const host = await startEngineTestHost({ home });

  await host.caller.plugin.activate({ pluginId: 'probe' });

  const [account] = await host.caller.plugins.accounts.list();

  if (!account) throw new Error('The probe added no Account');

  return { host, home, id: account.id };
}

const pluginsLog = (home: string): Promise<string> =>
  readFile(join(home, 'logs', 'plugins.log'), 'utf8');

it('logs each Account added and signed out, with its cause and no secret', async () => {
  const { host, home, id } = await signedIn();

  await host.caller.plugins.accounts.signOut({ id });

  const log = await pluginsLog(home);

  expect(log).toContain(
    `Account ${id} for ${accountHost} added by Plugin probe: signed in`,
  );
  expect(log).toContain(
    `Account ${id} for ${accountHost} from Plugin probe removed: signed out`,
  );
  expect(log).not.toContain(token);
}, 30_000);
