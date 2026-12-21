import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { expect, it, vi } from 'vitest';
import { discoverAuthorizationServer } from './mcp-oauth';

const endpoint = 'https://mcp.example.test/mcp';

// An authorization server that answers one metadata document, as JSON, whatever it says.
const replying = (metadata: Record<string, Json>): typeof globalThis.fetch =>
  vi.fn<typeof globalThis.fetch>(() =>
    Promise.resolve(
      new Response(JSON.stringify(metadata), {
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );

/*
 * An authorization server's own metadata is outside data, so one that answers and says nothing Argo can sign in with
 * is rejected, reported and counted rather than reaching the person as a `ZodError`
 * (`CODING_STANDARDS.md`, Adapters).
 */
it('refuses metadata it cannot read in the person’s words, and counts the rejection', async () => {
  const reported = vi.spyOn(console, 'error').mockImplementation(() => {});

  await expect(
    discoverAuthorizationServer(replying({ issuer: endpoint }), endpoint),
  ).rejects.toThrow('does not say how to sign in in a way Argo understands');

  expect(reported).toHaveBeenCalledWith(
    expect.stringContaining('MCP authorization server answers:'),
    expect.anything(),
  );
  expect(reported.mock.calls[0]?.[0]).toContain('#1');
  reported.mockRestore();
});

/*
 * RFC 8414 defines many more fields than Argo reads, and Sentry's metadata carries them, so the extra ones are no
 * reason to refuse a server Argo can otherwise sign in to.
 */
it('reads metadata that carries fields it has no use for', async () => {
  const read = await discoverAuthorizationServer(
    replying({
      issuer: 'https://mcp.example.test',
      authorization_endpoint: 'https://mcp.example.test/authorize',
      token_endpoint: 'https://mcp.example.test/token',
      revocation_endpoint: 'https://mcp.example.test/revoke',
      scopes_supported: ['org:read'],
    }),
    endpoint,
  );

  expect(read).toMatchObject({
    issuer: 'https://mcp.example.test',
    token_endpoint: 'https://mcp.example.test/token',
  });
});
