import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  McpBrokerResult,
  McpBrokerTools,
  type McpBrokerCall,
} from '@repo/contracts/mcp/broker';
import { productName } from '@repo/contracts/product-identity';
import { z } from 'zod';
import { mcpRejections } from './mcp-rejections';
import type { EnabledMcpServer } from './mcp-store';

const accepted = mcpRejections('MCP server answers');

/*
 * How the Server reaches an MCP endpoint and the authorization server beside it, and how it opens the owner's browser
 * for a Connect (#2622). Tests give it a fetch that trusts their fixture certificate and a browser they play themselves.
 */
export type McpNetwork = {
  fetch?: typeof globalThis.fetch;
  openBrowser?: (url: string) => Promise<void>;
  // How long the person has in the browser before the sign-in is given up and the callback port let go.
  consentLimitMs?: number;
};

/*
 * The Secret to present, read again for every request the endpoint is sent, so the sign-in the Project selected
 * decides each authorized call and a replaced or removed token reaches the next one (ADR-0065). `null` is an
 * unauthenticated server, which is sent no credential at all.
 */
export type McpCredential = () => Promise<string | null>;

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
  credential: McpCredential,
): Promise<McpEndpoint> {
  const client = new Client(clientInfo);

  const transport = new StreamableHTTPClientTransport(
    new URL(httpsUrl(server)),
    {
      redirectPolicy: 'same-origin',
      fetch: authorizing(network.fetch ?? globalThis.fetch, credential),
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
      accepted(
        toolList.safeParse({
          instructions: client.getInstructions() ?? null,
          tools: (await client.listTools()).tools,
        }),
        `this MCP server answered a tool list ${productName} cannot read.`,
      ),
    call: async (tool, args) =>
      accepted(
        McpBrokerResult.safeParse(
          await client.callTool({ name: tool, arguments: args }),
        ),
        `this MCP server answered the tool call in a shape ${productName} cannot read.`,
      ),
    close,
  };
}

/*
 * The Secret never leaves the Server: it is set on the request the Server itself makes, and the transport's
 * `same-origin` policy means an authenticated request that redirects elsewhere fails rather than carrying it there.
 */
const authorizing =
  (
    fetch: typeof globalThis.fetch,
    credential: McpCredential,
  ): typeof globalThis.fetch =>
  async (input, init) => {
    const token = await credential();

    if (token === null) return fetch(input, init);

    const headers = new Headers(init?.headers);
    headers.set('authorization', `Bearer ${token}`);

    return fetch(input, { ...init, headers });
  };

function httpsUrl({ kind, url, name }: EnabledMcpServer): string {
  if (kind !== 'https' || url === null)
    throw new Error(`MCP server ${name} has no HTTPS endpoint`);

  return url;
}
