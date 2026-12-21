import {
  emptySessionInput,
  startAcpEngine,
} from '@repo/engine/mocks/acp-engine';
import {
  echoTool,
  endpointInstructions,
  fixtureMcpFetch,
  mcpEndpoint,
  type McpEndpointFixture,
} from '@repo/engine/mocks/mcp-endpoint';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { connectBroker } from '../mocks/mcp-client';
import { publishCliAddress } from '../mocks/operations-cli';

type AcpHost = Awaited<ReturnType<typeof startAcpEngine>>;

const serverName = 'notes';

const project = 'project-1';

const brokeredText = 'over stdio';

const vendorRefusal = 'the vendor refused it';

/*
 * One managed server's broker, driven over real stdio exactly as its Session's Agent drives it: the command line and
 * environment come from the entry Argo put in the opening, so the server id and token are the ones Argo handed over.
 */
const BrokerEntry = z.strictObject({
  name: z.string(),
  command: z.string(),
  args: z.array(z.string()),
  env: z.array(z.strictObject({ name: z.string(), value: z.string() })),
});

type BrokerEntry = z.infer<typeof BrokerEntry>;

// One recorded `session/new`, read for the MCP servers Argo put in it.
const Opening = z.object({
  mcpServers: z.array(z.looseObject({ name: z.string() })),
});

type Opening = z.infer<typeof Opening>;

const brokerEntryIn = (opening: Opening, name: string): BrokerEntry =>
  BrokerEntry.parse(opening.mcpServers.find((server) => server.name === name));

type Brokered = {
  host: AcpHost;
  endpoint: McpEndpointFixture;
  serverId: string;
  entry: BrokerEntry;
};

// A Project with one enabled HTTPS server and an open Session, published so the broker can find this Server.
async function brokeredSession(
  options: Parameters<typeof mcpEndpoint>[0] = {},
): Promise<Brokered> {
  const openings: unknown[] = [];

  const host = await startAcpEngine({
    steps: [],
    responses: { 'session/new': [{ requests: openings }] },
    mcpNetwork: { fetch: await fixtureMcpFetch() },
  });

  publishCliAddress(host);
  const endpoint = await mcpEndpoint(options);

  const added = await host.caller.mcp.add({
    name: serverName,
    kind: 'https',
    url: endpoint.url,
  });

  await host.caller.mcp.enable({ projectId: project, serverId: added.id });

  await host.caller.session.new(emptySessionInput);

  return {
    host,
    endpoint,
    serverId: added.id,
    entry: brokerEntryIn(Opening.parse(openings.at(0)), serverName),
  };
}

it('serves the vendor’s own tools and instructions over stdio, under the name the person gave', async () => {
  const { endpoint, entry } = await brokeredSession();
  const client = await connectBroker(entry);

  expect(client.getServerVersion()).toMatchObject({ name: serverName });
  expect(client.getInstructions()).toBe(endpointInstructions);
  expect((await client.listTools()).tools).toEqual([
    expect.objectContaining({
      name: echoTool.name,
      description: echoTool.description,
      inputSchema: echoTool.inputSchema,
    }),
  ]);
  expect(endpoint.calls).toEqual([]);
}, 60_000);

it('forwards a tool call to the vendor with no credential and answers with the vendor’s result', async () => {
  const { endpoint, entry, serverId } = await brokeredSession();
  const client = await connectBroker(entry);

  expect(
    await client.callTool({
      name: 'echo',
      arguments: { text: brokeredText },
    }),
  ).toMatchObject({ content: [{ type: 'text', text: brokeredText }] });
  expect(endpoint.calls).toEqual([
    {
      tool: 'echo',
      arguments: { text: brokeredText },
      authorization: undefined,
    },
  ]);
  expect(entry.args).toEqual(['mcp-broker', serverId]);
}, 60_000);

// A tool the vendor itself refuses arrives as the vendor shaped it, so the Agent reads the refusal rather than a broker error.
it('passes the vendor’s own tool error through as it was answered', async () => {
  const { entry } = await brokeredSession({
    answer: () => ({
      isError: true,
      content: [{ type: 'text', text: vendorRefusal }],
    }),
  });

  const client = await connectBroker(entry);

  expect(
    await client.callTool({ name: 'echo', arguments: { text: 'this' } }),
  ).toMatchObject({
    isError: true,
    content: [{ type: 'text', text: vendorRefusal }],
  });
}, 60_000);

// The broker proves its Session before it serves anything: a server the Project never enabled never reaches stdio.
it('serves nothing for a server the Session’s Project has not enabled', async () => {
  const { host, endpoint, entry } = await brokeredSession();

  const other = await host.caller.mcp.add({
    name: 'ledger',
    kind: 'https',
    url: endpoint.url,
  });

  const client = await connectBroker({
    ...entry,
    args: ['mcp-broker', other.id],
  }).catch((cause: unknown) => cause);

  expect(client).toBeInstanceOf(Error);
  expect(
    await host.caller.mcp.listForProject({ projectId: 'project-1' }),
  ).toContainEqual(expect.objectContaining({ id: other.id, enabled: false }));
}, 60_000);

// The entry's token is the Session's broker token: a broker started without it serves nothing.
it('serves nothing without the token Argo put in the entry', async () => {
  const { entry } = await brokeredSession();

  const client = await connectBroker({
    ...entry,
    env: entry.env.filter(({ name }) => name !== 'ARGO_TOKEN'),
  }).catch((cause: unknown) => cause);

  expect(client).toBeInstanceOf(Error);
}, 60_000);
