import { writeFile } from 'node:fs/promises';
import type { RequestListener } from 'node:http';
import { request } from 'node:https';
import { join } from 'node:path';
import type { PluginNetwork } from '../src/plugins';
import { installed, fixtureNetwork, httpsServer } from './probe-plugin';
import { writePlugin } from './runtime-plugins';

export const accountHost = 'api.github.com';

// Provider and borrower run in separate workers, through the real Engine Plugin API.
type AccountPlugins = Awaited<ReturnType<typeof installed>> & {
  borrowerData: string;
};

const providerSource = `export async function register(argo) {
    argo.pages.define('/', { load: () => null, render: () => null });
    let id = await argo.secrets.get('account-id');
    if (!id) { id = await argo.accounts.add('${accountHost}', { label: 'Milad' });
      await argo.secrets.set('account-id', id); await argo.secrets.set(id, 'synthetic-token'); }
    await argo.accounts.provide('${accountHost}', { header: 'X-Api-Key', prefix: '' }, (account) => argo.secrets.get(account.id));
  }`;

const providerOptions: NonNullable<Parameters<typeof installed>[1]> = {
  accounts: [{ host: accountHost, page: '/' }],
  capabilities: [{ kind: 'fetch', host: accountHost }],
};

export async function accountPlugins(
  expression: string,
): Promise<AccountPlugins> {
  const probe = await installed(providerSource, providerOptions);

  await installBorrower(probe.home, expression);

  return { ...probe, borrowerData: join(probe.home, 'plugin-data/borrower') };
}

const installBorrower = async (
  home: string,
  expression: string,
): Promise<void> => {
  await writePlugin(home, {
    id: 'borrower',
    fixture: 'healthy',
    capabilities: [{ kind: 'fetch', host: '*', reason: 'Fixture APIs' }],
    operations: [borrowOperation],
  });
  await writeFile(
    join(home, 'shipped/borrower/index.mjs'),
    borrowerSource(home, expression),
  );
};

// The borrower's one Operation, which a run for a Project starts as its page's button would.
const borrowOperation = {
  name: 'borrow',
  label: 'Borrow the Account',
  description: 'Makes the call that borrows the Account.',
  tier: 'act' as const,
  policy: 'allow' as const,
};

// The run makes the call and writes its value or error to the borrower's data folder.
const borrowerSource = (home: string, expression: string): string =>
  `
    export function register(argo) {
      argo.operations.register('borrow', async () => {
        const out = '${home}/plugin-data/borrower/out.json';
        await (async () => ${expression})().then(
          (value) => argo.fs.write(out, JSON.stringify({ result: { value: value ?? null } })),
          (error) => argo.fs.write(out, JSON.stringify({ result: { error: error.message } })),
        );
        return null;
      });
    }
  `;

type ReceivedRequest = { host: string; token: string | undefined };

type AccountNetwork = {
  received: ReceivedRequest[];
  pluginNetwork: PluginNetwork;
};

export async function accountNetwork(): Promise<AccountNetwork> {
  const received: { host: string; token: string | undefined }[] = [];

  // A boundary adapter maps the synthetic public origins to the local TLS fixture.
  const pluginNetwork = await openAccountNetwork(accountRequests(received));

  return { pluginNetwork, received };
}

export async function openAccountNetwork(
  listener: RequestListener,
): Promise<PluginNetwork> {
  return accountNetworkPort(await httpsServer(listener));
}

const accountRequests =
  (received: ReceivedRequest[]): RequestListener =>
  (req, res): void => {
    received.push({
      host: req.headers.host ?? '',
      token: headerValue(req.headers['x-api-key']),
    });
    respondAccount(req.url, res);
  };

const respondAccount = (
  url: string | undefined,
  res: Parameters<RequestListener>[1],
): void => {
  if (url === '/redirect') {
    res.writeHead(302, { location: 'https://other.example/done' });
    res.end();
  } else {
    res.setHeader('content-type', 'application/json');
    res.end('{"worked":true}');
  }
};

const accountNetworkPort = async (port: number): Promise<PluginNetwork> => ({
  ...(await fixtureNetwork()),
  request: (url, options) =>
    request(new URL(`https://127.0.0.1:${port}${url.pathname}`), {
      ...options,
      servername: 'localhost',
      headers: { ...options.headers, host: url.host },
    }),
});

export function headerValue(
  value: string | string[] | undefined,
): string | undefined {
  return Array.isArray(value) ? value.join(', ') : value;
}
