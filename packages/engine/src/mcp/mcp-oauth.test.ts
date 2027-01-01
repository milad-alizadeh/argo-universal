import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { expect, it, vi } from 'vitest';
import { discoverSignIn } from './mcp-oauth';

const origin = 'https://mcp.example.test';

const endpoint = `${origin}/mcp`;

const metadata = {
  issuer: origin,
  authorization_endpoint: `${origin}/authorize`,
  token_endpoint: `${origin}/token`,
  code_challenge_methods_supported: ['S256'],
};

const resourceUrl = `${origin}/.well-known/oauth-protected-resource/mcp`;

const metadataUrl = `${origin}/.well-known/oauth-authorization-server`;

// A network that serves these documents as JSON, and answers 404 anywhere else.
const serving = (
  documents: Record<string, Record<string, Json>>,
): typeof globalThis.fetch =>
  vi.fn<typeof globalThis.fetch>((input) => {
    const found = documents[new Request(input).url];

    return Promise.resolve(
      new Response(JSON.stringify(found ?? {}), { status: found ? 200 : 404 }),
    );
  });

const notUnderstood = 'does not say how to sign in in a way Argo understands';

/*
 * An authorization server's own metadata is outside data, so one that answers and says nothing Argo can sign in with
 * is rejected, reported and counted rather than reaching the person as a `ZodError`
 * (`CODING_STANDARDS.md`, Adapters).
 */
it('refuses metadata it cannot read in the person’s words, and counts the rejection', async () => {
  const reported = vi.spyOn(console, 'error').mockImplementation(() => {});

  await expect(
    discoverSignIn(serving({ [metadataUrl]: { issuer: origin } }), endpoint),
  ).rejects.toThrow(notUnderstood);

  expect(reported).toHaveBeenCalledWith(
    expect.stringContaining('MCP authorization server answers:'),
    expect.anything(),
  );
  expect(reported.mock.calls[0]?.[0]).toContain('#1');
  reported.mockRestore();
});

/*
 * RFC 8414 defines many more fields than Argo reads, and Sentry's metadata carries them, so the extra ones are no
 * reason to refuse a server Argo can otherwise sign in to. This one says nothing of itself as a resource, as servers
 * of the older MCP revisions do not, so its own origin signs people in.
 */
it('reads metadata that carries fields it has no use for', async () => {
  const fetch = serving({
    [metadataUrl]: { ...metadata, scopes_supported: ['org:read'] },
  });

  expect(await discoverSignIn(fetch, endpoint)).toMatchObject({
    resource: endpoint,
    metadata: { token_endpoint: metadata.token_endpoint },
  });
});

it('follows a server to an authorization server on another origin', async () => {
  const issuer = 'https://login.example.test/tenant';

  const fetch = serving({
    [resourceUrl]: { resource: endpoint, authorization_servers: [issuer] },
    'https://login.example.test/.well-known/oauth-authorization-server/tenant':
      { ...metadata, issuer },
  });

  expect((await discoverSignIn(fetch, endpoint)).metadata.issuer).toBe(issuer);
});

it.each<{
  name: string;
  documents: Record<string, Record<string, Json>>;
}>([
  {
    name: 'a document that describes another server',
    documents: {
      [resourceUrl]: {
        resource: 'https://elsewhere.example.test/mcp',
        authorization_servers: [origin],
      },
      [metadataUrl]: metadata,
    },
  },
  {
    name: 'metadata issued by another server',
    documents: {
      [metadataUrl]: { ...metadata, issuer: 'https://elsewhere.example.test' },
    },
  },
  {
    name: 'a server without PKCE S256',
    documents: {
      [metadataUrl]: { ...metadata, code_challenge_methods_supported: [] },
    },
  },
])('refuses $name', async ({ documents }) => {
  await expect(discoverSignIn(serving(documents), endpoint)).rejects.toThrow(
    notUnderstood,
  );
});
