import { writeFile } from 'node:fs/promises';
import type { RequestListener } from 'node:http';
import { expect, it } from 'vitest';
import {
  accountHost,
  accountPlugins,
  headerValue,
  openAccountNetwork,
} from '#mocks/account-plugins';
import { startEngineTestHost } from '#mocks/engine';
import { probeResult, registeredProject } from '#mocks/probe-plugin';
import type { PluginNetwork } from '../index.ts';
import { PluginTestClock } from '../worker/test-clock';

const journeyMs = 8_000;

// Inside the host's 3 second startup answer limit. A fetch held open does not refresh it.
const tokenSeenMs = 2_000;

const providerSource = `export async function register(argo) {
  argo.pages.define('/', { load: () => null, render: () => null });
  let id = await argo.secrets.get('account-id');
  if (!id) {
    id = await argo.accounts.add('${accountHost}', { label: 'Milad' });
    await argo.secrets.set('account-id', id);
    await argo.secrets.set(id, 'synthetic-token');
  }
  await argo.accounts.provide('${accountHost}', { header: 'X-Api-Key', prefix: '' }, (account) => argo.secrets.get(account.id));
  await argo.fetch('https://${accountHost}/hold');
}`;

type HeldNetwork = {
  pluginNetwork: PluginNetwork;
  held: Promise<void>;
  release: () => void;
  received: { host: string; token: string | undefined }[];
};

// `/hold` stays open until release, so register() is still running after provide().
async function heldNetwork(): Promise<HeldNetwork> {
  const received: HeldNetwork['received'] = [];
  const held = Promise.withResolvers<void>();
  const opened = Promise.withResolvers<void>();

  const pluginNetwork = await openAccountNetwork(
    holdRequests(received, held.resolve, opened.promise),
  );

  return {
    pluginNetwork,
    held: held.promise,
    release: opened.resolve,
    received,
  };
}

const holdRequests =
  (
    received: HeldNetwork['received'],
    arrived: () => void,
    opened: Promise<void>,
  ): RequestListener =>
  (req, res): void => {
    received.push({
      host: req.headers.host ?? '',
      token: headerValue(req.headers['x-api-key']),
    });

    if (req.url === '/hold') {
      arrived();
      void opened.then(() => {
        res.setHeader('content-type', 'application/json');
        res.end('{"held":true}');
      });

      return;
    }

    res.setHeader('content-type', 'application/json');
    res.end('{"worked":true}');
  };

const borrowExpression = `{ const response = await argo.fetch('https://${accountHost}/done', { account: '${accountHost}' }); return response && response.json(); }`;

it(
  'answers an Account token asked for while its provider is still registering',
  async () => {
    await registeredProject();
    const plugins = await accountPlugins(borrowExpression);

    await writeFile(plugins.entry, providerSource);
    const network = await heldNetwork();

    const host = await startEngineTestHost({
      home: plugins.home,
      pluginNetwork: network.pluginNetwork,
      pluginClock: new PluginTestClock(0),
    });

    const activation = host.caller.plugin.activate({ pluginId: 'probe' });

    await network.held;
    const [project] = await host.caller.project.list();

    if (!project) throw new Error('Missing fixture Project');

    const borrowed = host.caller.plugins.run({
      pluginId: 'borrower',
      operation: 'borrow',
      args: {},
      projectId: project.id,
    });

    // This request is sent only after the provider answers the Account token, and /hold is still open.
    await expect
      .poll(() => network.received, { timeout: tokenSeenMs })
      .toContainEqual({
        host: accountHost,
        token: 'synthetic-token',
      });
    network.release();
    await activation;
    await borrowed;

    expect(await probeResult(plugins.borrowerData)).toEqual({
      result: { value: { worked: true } },
    });
  },
  journeyMs,
);
