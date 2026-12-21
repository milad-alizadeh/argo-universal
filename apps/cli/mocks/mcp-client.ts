import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
  StdioClientTransport,
  type StdioServerParameters,
} from '@modelcontextprotocol/sdk/client/stdio.js';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { onTestFinished } from 'vitest';
import { z } from 'zod';

const entry = fileURLToPath(new URL('../bin/argo.mjs', import.meta.url));

const launcherErrors = new WeakMap<Client, string[]>();

// What `argo mcp` has written to standard error so far.
export const mcpStderr = (client: Client): string =>
  (launcherErrors.get(client) ?? []).join('');

function recordStderr(client: Client, transport: StdioClientTransport): void {
  const errors: string[] = [];
  launcherErrors.set(client, errors);
  transport.stderr?.on('data', (chunk: Buffer) => errors.push(String(chunk)));
}

type LauncherEnvironment = NonNullable<StdioServerParameters['env']>;

interface McpClientFixture {
  client: Client;
  transport: StdioClientTransport;
}

export function createMcpClient(
  home: string,
  token?: string,
  options: { cwd?: string; env?: LauncherEnvironment } = {},
): McpClientFixture {
  const client = new Client({ name: 'argo-test', version: '1.0.0' });

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entry, 'mcp'],
    cwd: options.cwd,
    env: { ...clientEnvironment(home, token), ...options.env },
    stderr: 'pipe',
  });

  recordStderr(client, transport);
  onTestFinished(() => client.close());

  return { client, transport };
}

// `extra` is what the Engine adds to the launcher's environment for one Session.
export async function connectMcp(
  home: string,
  token?: string,
  extra: LauncherEnvironment = {},
): Promise<Client> {
  const { client, transport } = createMcpClient(home, token, { env: extra });
  await client.connect(transport);

  return client;
}

function clientEnvironment(
  home: string,
  token: string | undefined,
): LauncherEnvironment {
  const env: LauncherEnvironment = { ARGO_HOME: home };

  if (token !== undefined) env.ARGO_TOKEN = token;

  return env;
}

// One managed server's broker, started as Argo starts it: the command line and environment from the Session's own entry.
export async function connectBroker(server: BrokerEntry): Promise<Client> {
  const { client, transport } = createBrokerClient(server);
  await client.connect(transport);

  return client;
}

/*
 * What a broker wrote before it refused to serve. A broker the Server turns away exits instead of speaking stdio, so
 * the reason is only on its standard error.
 */
export async function brokerRefusal(server: BrokerEntry): Promise<string> {
  const { client, transport } = createBrokerClient(server);

  return await client.connect(transport).then(
    () => 'the broker served this Session',
    () => mcpStderr(client),
  );
}

type BrokerEntry = {
  args: string[];
  env: { name: string; value: string }[];
};

function createBrokerClient(server: BrokerEntry): McpClientFixture {
  const client = new Client({ name: 'argo-test', version: '1.0.0' });

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entry, ...server.args],
    env: Object.fromEntries(
      server.env.map(({ name, value }) => [name, value] as const),
    ),
    stderr: 'pipe',
  });

  recordStderr(client, transport);
  onTestFinished(() => client.close());

  return { client, transport };
}

export function callMcp(
  client: Client,
  arguments_: Record<string, Json>,
): ReturnType<Client['callTool']> {
  return client.callTool({ name: 'operation_run', arguments: arguments_ });
}

const textResult = z.object({
  content: z.tuple([z.object({ type: z.literal('text'), text: z.string() })]),
});

export function mcpValue(
  response: Awaited<ReturnType<Client['callTool']>>,
): Json {
  return z.json().parse(JSON.parse(textResult.parse(response).content[0].text));
}
