import type { McpServer } from '@repo/contracts/operations';
import { productName } from '@repo/contracts/product-identity';
import { z } from 'zod';
import { openMcpEndpoint, type McpNetwork } from './mcp-client';
import type { AuthorizationMetadata } from './mcp-oauth';
import { mcpRejections } from './mcp-rejections';

const { accepted, body } = mcpRejections('MCP account answers');

/*
 * Whose account a sign-in is, as the vendor answered it and never as Argo guessed it (ADR-0065). `identity` is stable
 * and decides whether a reconnect is the same account; `name` is what the person recognises it by.
 */
export type McpAccount = { identity: string | null; name: string | null };

const unknownAccount: McpAccount = { identity: null, name: null };

const longestName = 200;

// A vendor's text as one line of plain text, since it is drawn in Settings as the account's name.
const nameOf = (
  ...offered: readonly (string | null | undefined)[]
): string | null => {
  const names = offered.map((name) =>
    (name ?? '')
      .replaceAll(/[\p{C}\s]+/gu, ' ')
      .trim()
      .slice(0, longestName),
  );

  return names.find((name) => name !== '') ?? null;
};

export type AccountReading = {
  server: Extract<McpServer, { kind: 'https' }>;
  metadata: AuthorizationMetadata;
  access: string;
  network: McpNetwork;
};

/*
 * Each vendor is asked its own way, because MCP itself has no answer: a well-known server through the tool its
 * vendor serves for it, and any other through the identity endpoint its authorization server declares, if it does.
 */
export function readAccount(reading: AccountReading): Promise<McpAccount> {
  return reading.server.id === 'sentry'
    ? readSentryAccount(reading)
    : readDeclaredAccount(reading);
}

// Sentry's `whoami` as its MCP server answers it: getsentry/sentry-mcp, `tools/catalog/whoami.ts`.
const SentryWhoami = z.object({
  structuredContent: z.object({
    user: z.object({
      id: z.union([z.string().min(1), z.number()]),
      name: z.string().nullish(),
      email: z.string().nullish(),
    }),
  }),
});

/*
 * Sentry's metadata declares no identity endpoint, but its server says who is signed in. An answer Argo cannot read
 * leaves the account unknown, which Settings says: the sign-in itself is good, and a later Connect then counts as
 * another account rather than being trusted to be this one.
 */
async function readSentryAccount({
  server,
  access,
  network,
}: AccountReading): Promise<McpAccount> {
  try {
    const endpoint = await openMcpEndpoint(
      { ...server, signInId: null },
      network,
      () => Promise.resolve(access),
    );

    try {
      const { id, name, email } = accepted(
        SentryWhoami.safeParse(await endpoint.call('whoami', {})),
        `${server.name} answered whose account this is in a shape ${productName} cannot read.`,
      ).structuredContent.user;

      return { identity: String(id), name: nameOf(email, name) };
    } finally {
      await endpoint.close();
    }
  } catch {
    return unknownAccount;
  }
}

const DeclaredIdentity = z.object({
  sub: z.string().min(1),
  email: z.string().nullish(),
  preferred_username: z.string().nullish(),
  name: z.string().nullish(),
});

/*
 * A server that declares no identity endpoint confirms no account, and Argo says so rather than guessing one. A server
 * that does declare one and then will not answer is a different matter: Argo has not verified anything, so it refuses
 * rather than treating this as a person it has never seen.
 */
async function readDeclaredAccount({
  metadata,
  access,
  network,
}: AccountReading): Promise<McpAccount> {
  const endpoint = metadata.userinfo_endpoint;

  if (endpoint === undefined) return unknownAccount;

  const reply = await (network.fetch ?? globalThis.fetch)(endpoint, {
    redirect: 'error',
    headers: { authorization: `Bearer ${access}`, accept: 'application/json' },
  }).catch(() => null);

  const unnameable = `${new URL(metadata.issuer).host} would not say which account this sign-in is for, so ${productName} cannot tell it from another.`;

  if (reply?.ok !== true) throw new Error(unnameable);

  const person = await body(DeclaredIdentity, reply, unnameable);

  return {
    identity: person.sub,
    name: nameOf(person.email, person.preferred_username, person.name),
  };
}
