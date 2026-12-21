import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  McpBrokerResult,
  McpBrokerTools,
  type McpBrokerCall,
} from '@repo/contracts/mcp/broker';
import { productName } from '@repo/contracts/product-identity';
import { z } from 'zod';
import type { EnabledMcpServer } from './mcp-store';

// How the Server reaches an MCP endpoint; tests give it a fetch that trusts their fixture certificate.
export type McpNetwork = { fetch?: typeof globalThis.fetch };

type McpEndpointTools = Omit<McpBrokerTools, 'name'>;

export type McpEndpoint = {
  tools: () => Promise<McpEndpointTools>;
  call: (
    tool: string,
    args: McpBrokerCall['arguments'],
  ) => Promise<McpBrokerResult>;
  close: () => Promise<void>;
};

// What the vendor answered, checked as JSON before it crosses the control connection to the broker.
const toolList = z.strictObject({
  instructions: McpBrokerTools.shape.instructions,
  tools: McpBrokerTools.shape.tools,
});

export const clientInfo = { name: productName, version: '1.0.0' };

/*
 * `redirectPolicy: 'same-origin'` is the strict policy ADR-0065 asks for: an authenticated request that redirects to
 * another origin is refused rather than followed, and the refusal names the redirect. Plugin `argo.fetch` keeps its
 * own policy, which strips credentials and follows (`plugins/services/plugin-fetch.ts`).
 */
export async function openMcpEndpoint(
  server: EnabledMcpServer,
  network: McpNetwork,
): Promise<McpEndpoint> {
  const client = new Client(clientInfo);

  const transport = new StreamableHTTPClientTransport(
    new URL(httpsUrl(server)),
    {
      redirectPolicy: 'same-origin',
      ...(network.fetch && { fetch: network.fetch }),
    },
  );

  await client.connect(transport);

  return clientEndpoint(client, () => client.close());
}

/*
 * One endpoint over a connected client, whatever transport reached it: what the vendor answers is checked as JSON
 * before it crosses the control connection to the broker, and `close` is how that transport is given up.
 */
export function clientEndpoint(
  client: Client,
  close: () => Promise<void>,
): McpEndpoint {
  return {
    tools: async () =>
      toolList.parse({
        instructions: client.getInstructions() ?? null,
        tools: (await client.listTools()).tools,
      }),
    call: async (tool, args) =>
      McpBrokerResult.parse(
        await client.callTool({ name: tool, arguments: args }),
      ),
    close,
  };
}

function httpsUrl({ kind, url, name }: EnabledMcpServer): string {
  if (kind !== 'https' || url === null)
    throw new Error(`MCP server ${name} has no HTTPS endpoint`);

  return url;
}
