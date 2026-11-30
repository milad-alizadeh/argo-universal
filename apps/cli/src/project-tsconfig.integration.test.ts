import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { createMcpClient, mcpStderr } from '../mocks/mcp-client';

it('starts the Argo MCP server from a Checkout that remaps zod', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'argo-cli-project-tsconfig-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  await writeFile(
    join(directory, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: { paths: { zod: ['./remapped-zod.ts'] } },
    }),
  );
  await writeFile(
    join(directory, 'remapped-zod.ts'),
    "throw new Error('Loaded Zod from the Session Checkout');",
  );

  const { client, transport } = createMcpClient(directory, 'x', {
    cwd: directory,
    env: { PATH: process.env.PATH ?? '' },
  });

  const startupError = await client
    .connect(transport)
    .catch((error: unknown) => error);
  expect(startupError, mcpStderr(client)).toBeUndefined();
  expect(client.getServerVersion()?.name, mcpStderr(client)).toBe('argo');
}, 30_000);
