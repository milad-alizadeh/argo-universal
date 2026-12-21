import { spawn, type ChildProcess } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
  ReadBuffer,
  serializeMessage,
} from '@modelcontextprotocol/sdk/shared/stdio.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';
import { productCompatibility } from '@repo/contracts/product-identity';
import { stopProcessGroup, supportsProcessGroups } from '@repo/process/group';
import { shellEnvironment } from '@repo/process/login-environment';
import { clientEndpoint, clientInfo, type McpEndpoint } from './mcp-client';
import type { EnabledMcpServer } from './mcp-store';

// The command as it was approved: no shell stands between Argo and it, so no argument can become shell syntax.
type LocalCommand = { command: string; args: string[] };

// Where one Session's process runs and what it is given besides the Server Device's own environment (ADR-0065).
export type McpProcessPlace = {
  cwd: string;
  env: { name: string; value: string }[];
};

// Long enough for a server to leave its stdio cleanly, short enough that one Session's end is not held up by it.
const stopGraceMs = 500;

/*
 * A local MCP server over stdio, started on demand for one Session. It leads its own process group, so stopping it
 * also ends whatever it launched and leaves no orphan behind (`agents/acp/process.ts` does the same).
 */
class McpProcessTransport implements Transport {
  private child?: ChildProcess;
  private readonly reading = new ReadBuffer();
  public onclose?: () => void;
  public onerror?: (error: Error) => void;
  public onmessage?: (message: JSONRPCMessage) => void;
  public constructor(
    private readonly command: LocalCommand,
    private readonly place: McpProcessPlace,
    private readonly environment: NodeJS.ProcessEnv,
  ) {}
  public start(): Promise<void> {
    const child = spawn(this.command.command, this.command.args, {
      cwd: this.place.cwd,
      env: this.environment,
      detached: supportsProcessGroups,
      stdio: ['pipe', 'pipe', 'inherit'],
    });

    this.child = child;

    return new Promise<void>((resolve, reject) => {
      child.once('error', reject);
      child.once('spawn', () => {
        this.attach(child);
        resolve();
      });
    });
  }
  private attach(child: ChildProcess): void {
    child.once('error', (cause) => this.onerror?.(cause));
    child.once('close', () => this.onclose?.());
    child.stdout?.on('data', (chunk: Buffer) => this.accept(chunk));
  }
  private accept(chunk: Buffer): void {
    this.reading.append(chunk);

    for (let message = this.read(); message !== null; message = this.read())
      this.onmessage?.(message);
  }
  private read(): JSONRPCMessage | null {
    try {
      return this.reading.readMessage();
    } catch (cause) {
      this.onerror?.(cause instanceof Error ? cause : new Error(String(cause)));

      return null;
    }
  }
  public send(message: JSONRPCMessage): Promise<void> {
    const stdin = this.child?.stdin;

    if (!stdin) throw new Error('The MCP server is not running');
    stdin.write(serializeMessage(message));

    return Promise.resolve();
  }
  public async close(): Promise<void> {
    const child = this.child;
    this.child = undefined;

    if (!child) return;

    const exited = new Promise<void>((resolve) =>
      child.once('close', () => resolve()),
    );

    child.stdin?.end();
    await this.release(child);
    await exited;
  }
  // Its own group goes down with it; without groups the process itself is all Argo can end.
  private async release(child: ChildProcess): Promise<void> {
    if (child.pid === undefined || !supportsProcessGroups) {
      child.kill('SIGKILL');

      return;
    }

    await stopProcessGroup(child.pid, stopGraceMs);
  }
}

/*
 * The Server Device's own login environment, so a command installed where the person installed it is found, with
 * the variables this server was configured with laid over it. A local MCP server is not an Argo caller, so it is
 * given neither the Session's token nor where this Server keeps its data, whatever the login shell printed.
 */
async function processEnvironment(
  place: McpProcessPlace,
): Promise<NodeJS.ProcessEnv> {
  const base = { ...(await shellEnvironment(place.cwd)) };
  delete base[productCompatibility.environment.token];
  delete base[productCompatibility.environment.home];

  for (const { name, value } of place.env) base[name] = value;

  return base;
}

export async function openMcpProcess(
  server: EnabledMcpServer,
  place: McpProcessPlace,
): Promise<McpEndpoint> {
  const client = new Client(clientInfo);

  const transport = new McpProcessTransport(
    localCommand(server),
    place,
    await processEnvironment(place),
  );

  try {
    await client.connect(transport);
  } catch (cause) {
    await transport.close();
    throw cause;
  }

  return clientEndpoint(client, () => transport.close());
}

function localCommand({
  kind,
  command,
  args,
  name,
}: EnabledMcpServer): LocalCommand {
  if (kind !== 'command' || command === null)
    throw new Error(`MCP server ${name} has no local command`);

  return { command, args };
}
