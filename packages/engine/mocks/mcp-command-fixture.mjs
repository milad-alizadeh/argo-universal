import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

/*
 * A local MCP server over stdio, as an installed command would be, for #2620's process tests.
 * It serves one `report` tool answering where it runs, what environment it was given, which descendant it launched
 * and how many times this process has been called, so a test can tell two processes apart and prove state is not shared.
 * It also reports Argo's own two variables, so a test can prove they never reach a command Argo did not write.
 * The descendant stays in this process's group, so only releasing that group leaves no orphan behind.
 */
const descendant = spawn(
  process.execPath,
  ['-e', 'setInterval(() => {}, 1000)'],
  { stdio: 'ignore' },
);

let calls = 0;

const reportTool = {
  name: 'report',
  description: 'Answers where this process runs and what it was given.',
  inputSchema: { type: 'object', properties: {} },
};

const report = () => {
  calls += 1;

  return {
    cwd: process.cwd(),
    pid: process.pid,
    descendant: descendant.pid,
    value: process.env.FIXTURE_VALUE ?? null,
    other: process.env.FIXTURE_OTHER ?? null,
    token: process.env.ARGO_TOKEN ?? null,
    home: process.env.ARGO_HOME ?? null,
    calls,
  };
};

const answer = (request) => {
  if (request.method === 'initialize')
    return {
      protocolVersion: request.params.protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: 'mcp-command-fixture', version: '1.0.0' },
    };

  if (request.method === 'tools/list') return { tools: [reportTool] };

  if (request.method === 'tools/call')
    return { content: [{ type: 'text', text: JSON.stringify(report()) }] };

  throw new Error(`Unknown method ${request.method}`);
};

const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);

const handle = (request) => {
  try {
    send({ jsonrpc: '2.0', id: request.id, result: answer(request) });
  } catch (cause) {
    send({
      jsonrpc: '2.0',
      id: request.id,
      error: { code: -32_601, message: String(cause) },
    });
  }
};

createInterface({ input: process.stdin }).on('line', (line) => {
  const message = JSON.parse(line);

  // A notification carries no id and takes no answer.
  if (message.id !== undefined) handle(message);
});
