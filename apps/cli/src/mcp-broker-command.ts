import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { McpBrokerCall, type McpBrokerTools } from '@repo/contracts/mcp/broker';
import { z } from 'zod';
import type { CliIo } from './cli';
import { parseUsage } from './command-error';
import type { ControlClient } from './control-client';

/*
 * One managed MCP server, as its Session's Agent sees it (ADR-0065). This process holds no credential: it asks the
 * Server for the tools and forwards every call there with the Session's own token, and the Server checks the call
 * against what that Session was given before it reaches the vendor.
 */
export async function runMcpBroker(
  args: string[],
  { client }: CliIo,
): Promise<number> {
  const [server] = parseUsage(() => z.tuple([z.string().min(1)]).parse(args));
  const tools = await client.mcpTools(server);

  await brokerServer(client, server, tools).connect(new StdioServerTransport());

  return 0;
}

function brokerServer(
  client: ControlClient,
  server: string,
  { name, instructions, tools }: McpBrokerTools,
): Server {
  const broker = new Server(
    { name, version: '1.0.0' },
    {
      capabilities: { tools: {} },
      ...(instructions !== null && { instructions }),
    },
  );

  broker.setRequestHandler(ListToolsRequestSchema, () => ({ tools }));
  broker.setRequestHandler(CallToolRequestSchema, ({ params }) =>
    client.mcpCall(
      McpBrokerCall.parse({
        server,
        tool: params.name,
        arguments: params.arguments ?? {},
      }),
    ),
  );

  return broker;
}
