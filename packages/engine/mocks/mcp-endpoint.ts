import type {
  IncomingHttpHeaders,
  IncomingMessage,
  OutgoingHttpHeaders,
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
import { fixtureHttpsServer } from './fixture-https';
import { fixtureTls } from './fixture-tls';

// What every fixture endpoint tells its Client about itself, so a test can prove the broker forwards it.
export const endpointInstructions = 'Answer with the text you were given.';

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

// One HTTP request the endpoint received, whether or not it became a tool call.
type McpEndpointRequest = {
  method: string;
  authorization: string | undefined;
};

export type McpEndpointFixture = {
  url: string;
  // Every tool call the endpoint answered, so a test can prove what reached it and what did not.
  calls: McpEndpointCall[];
  // Every request that reached it at all, so a test can prove an endpoint was never spoken to.
  requests: McpEndpointRequest[];
  // Turns the endpoint away, as a vendor that is down does, until a test lets it answer again.
  refuse: (refusing: boolean) => void;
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
  const requests: McpEndpointRequest[] = [];
  let refusing = false;

  const { server: listening, port } = await fixtureHttpsServer(
    (incoming, outgoing) => {
      // A path the vendor's own OAuth endpoints answer is not a request to its MCP endpoint, and is not recorded as one.
      if (options.routes?.(incoming, outgoing)) return;

      requests.push({
        method: incoming.method ?? '',
        authorization: incoming.headers.authorization,
      });

      const away = turnedAway({ options, refusing, incoming });

      if (away) {
        outgoing.writeHead(away.status, away.headers);
        outgoing.end(away.body);

        return;
      }

      void readBody(incoming).then((body) =>
        answerRequest({ incoming, outgoing, body, calls, options }),
      );
    },
  );

  // It ends with the process rather than a test, so the App's e2e Engine can serve one too.
  listening.unref();

  return {
    url: `https://localhost:${port}/mcp`,
    calls,
    requests,
    refuse: (next) => {
      refusing = next;
    },
  };
}

type TurningAway = {
  options: EndpointOptions;
  refusing: boolean;
  incoming: IncomingMessage;
};

type TurnedAway = {
  status: number;
  headers?: OutgoingHttpHeaders;
  body?: string;
};

/*
 * Everything the endpoint answers without its MCP server hearing a word: a vendor that moved, a vendor that is down,
 * and a credential the vendor does not accept.
 */
function turnedAway({
  options,
  refusing,
  incoming,
}: TurningAway): TurnedAway | undefined {
  if (options.redirectTo !== undefined)
    return { status: 307, headers: { location: options.redirectTo } };

  if (refusing) return { status: 503 };

  if (refused(options, incoming.headers.authorization))
    return {
      status: 401,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ error: 'invalid_token' }),
    };

  return undefined;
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
    { capabilities: { tools: {} }, instructions: endpointInstructions },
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
 * A fetch the MCP client reaches a fixture endpoint through, trusting the throwaway certificate and otherwise
 * behaving as `fetch` does: it follows a redirect unless the caller asked it not to, so the MCP client's own
 * `same-origin` policy is the only thing that can refuse a cross-origin one.
 *
 * `standIns` answers a real vendor's host from a fixture, so a test connects a well-known server at its own address
 * and nothing leaves this computer; the fixture is asked under the vendor's host, so what it says of itself matches.
 */
export async function fixtureMcpFetch(
  standIns: Readonly<Record<string, string>> = {},
): Promise<typeof globalThis.fetch> {
  const { cert } = await fixtureTls();
  const send = sendThrough(cert, standIns);

  return (input, init) =>
    followRedirects(send, { url: urlOf(input), init, followed: 0 });
}

type SendRequest = (
  url: string,
  init: RequestInit | undefined,
) => Promise<Response>;

const sendThrough =
  (cert: string, standIns: Readonly<Record<string, string>>): SendRequest =>
  (url, init) =>
    new Promise<Response>((resolve, reject) => {
      const asked = new URL(url);
      const standIn = standIns[asked.host];

      const outgoing = request(
        standIn ? new URL(asked.pathname + asked.search, standIn) : asked,
        {
          method: init?.method ?? 'GET',
          headers: { ...headersOf(init), host: asked.host },
          ca: cert,
          servername: 'localhost',
        },
        (incoming) => void answer(incoming).then(resolve, reject),
      );

      outgoing.on('error', reject);

      if (typeof init?.body === 'string') outgoing.write(init.body);
      outgoing.end();
    });

const redirectStatuses = new Set([301, 302, 303, 307, 308]);

// What `fetch` leaves to the caller: `manual` and `error` hand the redirect response back instead of following it.
const keptManual = (init: RequestInit | undefined): boolean =>
  init?.redirect === 'manual' || init?.redirect === 'error';

const maxRedirects = 5;

type Following = {
  url: string;
  init: RequestInit | undefined;
  followed: number;
};

async function followRedirects(
  send: SendRequest,
  { url, init, followed }: Following,
): Promise<Response> {
  const response = await send(url, init);
  const location = response.headers.get('location');

  if (
    keptManual(init) ||
    location === null ||
    !redirectStatuses.has(response.status) ||
    followed === maxRedirects
  )
    return response;

  return followRedirects(send, {
    url: new URL(location, url).href,
    init,
    followed: followed + 1,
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
