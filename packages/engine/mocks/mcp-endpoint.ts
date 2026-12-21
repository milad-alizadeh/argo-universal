import type {
  IncomingHttpHeaders,
  IncomingMessage,
  ServerResponse,
} from 'node:http';
import { request } from 'node:https';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { McpBrokerCall } from '@repo/contracts/mcp/broker';
import { z } from 'zod';
import { fixtureTls } from './fixture-tls';
import { httpsServer } from './probe-plugin';

// One tool every fixture endpoint serves, which echoes what it was called with.
export const echoTool: Tool = {
  name: 'echo',
  description: 'Answers with the text it was given.',
  inputSchema: {
    type: 'object',
    properties: { text: { type: 'string' } },
    required: ['text'],
  },
};

type McpEndpointCall = {
  tool: string;
  arguments: McpBrokerCall['arguments'];
  authorization: string | undefined;
};

export type McpEndpointFixture = {
  url: string;
  // Every tool call the endpoint answered, so a test can prove what reached it and what did not.
  calls: McpEndpointCall[];
  // Every request the endpoint was sent at all, so a test can prove an origin received nothing.
  requests: { authorization: string | undefined }[];
};

type EndpointOptions = {
  // Where the endpoint answers every request with a redirect instead, as a vendor moving its endpoint would.
  redirectTo?: string;
  // What one tool call answers; a thrown error becomes the vendor's own failure.
  answer?: (call: McpEndpointCall) => CallToolResult;
  // The only credential the endpoint accepts; any other is refused as the vendor refuses an invalid token.
  requireToken?: string;
  /*
   * Paths the endpoint answers itself before its MCP transport sees them, as a vendor serving its own OAuth endpoints
   * beside its MCP endpoint does (#2622). It answers true for a path it took.
   */
  routes?: (incoming: IncomingMessage, outgoing: ServerResponse) => boolean;
};

const answered = (call: McpEndpointCall): CallToolResult => ({
  content: [{ type: 'text', text: textOf(call) }],
});

const textOf = ({ arguments: args }: McpEndpointCall): string => {
  const text = args?.['text'];

  return typeof text === 'string' ? text : '';
};

/*
 * A controlled MCP endpoint over HTTPS, speaking the streamable HTTP transport with plain JSON answers. It is the
 * one place a test's MCP server lives; `fixtureMcpFetch` is what makes the Server trust its certificate.
 */
export async function mcpEndpoint(
  options: EndpointOptions = {},
): Promise<McpEndpointFixture> {
  const calls: McpEndpointCall[] = [];
  const requests: McpEndpointFixture['requests'] = [];

  const port = await httpsServer((incoming, outgoing) => {
    // A path the vendor's own OAuth endpoints answer is not a request to its MCP endpoint, and is not recorded as one.
    if (options.routes?.(incoming, outgoing)) return;

    requests.push({ authorization: incoming.headers.authorization });
    served({ incoming, outgoing, calls, options });
  });

  return { url: `https://localhost:${port}/mcp`, calls, requests };
}

type Serving = Omit<Answering, 'body'>;

// What the endpoint itself answers: a vendor that moved, a credential it refuses, or the MCP transport.
function served({ incoming, outgoing, calls, options }: Serving): void {
  if (options.redirectTo !== undefined) {
    outgoing.writeHead(307, { location: options.redirectTo });
    outgoing.end();

    return;
  }

  if (refused(options, incoming.headers.authorization)) {
    outgoing.writeHead(401, { 'content-type': 'application/json' });
    outgoing.end(JSON.stringify({ error: 'invalid_token' }));

    return;
  }

  void readBody(incoming).then((body) =>
    answerRequest({ incoming, outgoing, body, calls, options }),
  );
}

const refused = (
  { requireToken }: EndpointOptions,
  authorization: string | undefined,
): boolean =>
  requireToken !== undefined && authorization !== `Bearer ${requireToken}`;

type Answering = {
  incoming: IncomingMessage;
  outgoing: ServerResponse;
  body: RequestBody;
  calls: McpEndpointCall[];
  options: EndpointOptions;
};

// Stateless streamable HTTP: one server and transport per request, as the MCP SDK's own stateless example does.
async function answerRequest({
  incoming,
  outgoing,
  body,
  calls,
  options,
}: Answering): Promise<void> {
  const server = new Server(
    { name: 'fixture', version: '1.0.0' },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: [echoTool],
  }));
  server.setRequestHandler(CallToolRequestSchema, ({ params }) => {
    const call: McpEndpointCall = {
      tool: params.name,
      arguments: McpBrokerCall.shape.arguments.parse(params.arguments),
      authorization: incoming.headers.authorization,
    };

    calls.push(call);

    return (options.answer ?? answered)(call);
  });

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  await server.connect(transport);
  outgoing.on('close', () => void server.close());
  await transport.handleRequest(incoming, outgoing, body);
}

// The JSON-RPC payload the endpoint was sent, parsed once and handed to the transport.
const RequestBody = z.json().optional();

type RequestBody = z.infer<typeof RequestBody>;

async function readBody(incoming: IncomingMessage): Promise<RequestBody> {
  const chunks: Buffer[] = [];

  for await (const chunk of incoming) chunks.push(Buffer.from(chunk));

  const text = Buffer.concat(chunks).toString('utf8');

  return RequestBody.parse(text === '' ? undefined : JSON.parse(text));
}

/*
 * A fetch the MCP client reaches a fixture endpoint through, trusting the throwaway certificate and following no
 * redirect, so the client's own `same-origin` policy is what decides whether a redirect is refused.
 */
export async function fixtureMcpFetch(): Promise<typeof globalThis.fetch> {
  const { cert } = await fixtureTls();

  return (input, init) =>
    new Promise<Response>((resolve, reject) => {
      const outgoing = request(
        new URL(urlOf(input)),
        {
          method: init?.method ?? 'GET',
          headers: headersOf(init),
          ca: cert,
          servername: 'localhost',
        },
        (incoming) => void answer(incoming).then(resolve, reject),
      );

      outgoing.on('error', reject);

      if (typeof init?.body === 'string') outgoing.write(init.body);
      outgoing.end();
    });
}

const urlOf = (input: Parameters<typeof globalThis.fetch>[0]): string =>
  typeof input === 'string' || input instanceof URL ? String(input) : input.url;

function headersOf(init: RequestInit | undefined): Record<string, string> {
  return Object.fromEntries(new Headers(init?.headers).entries());
}

async function answer(incoming: IncomingMessage): Promise<Response> {
  const chunks: Buffer[] = [];

  for await (const chunk of incoming) chunks.push(Buffer.from(chunk));
  const status = incoming.statusCode ?? 500;

  return new Response(bodyOf(status, Buffer.concat(chunks)), {
    status,
    headers: plainHeaders(incoming.headers),
  });
}

// A redirect or a 204 carries no body a Response may hold.
const bodyOf = (status: number, body: Buffer): Buffer | null =>
  status === 204 || status === 304 || (status >= 300 && status < 400)
    ? null
    : body;

const plainHeaders = (headers: IncomingHttpHeaders): [string, string][] =>
  Object.entries(headers).flatMap(([name, value]): [string, string][] =>
    value === undefined
      ? []
      : [[name, Array.isArray(value) ? value.join(', ') : value]],
  );
