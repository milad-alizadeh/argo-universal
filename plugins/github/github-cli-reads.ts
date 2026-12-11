import type { Argo } from '@argo/plugin-kit';
import { graphqlReadOf } from './graphql-reads';
import { valueAt, type Json } from './json';
import { dataOf, graphql } from './pull-graphql';
import {
  cliReasonHeader,
  githubHost,
  isRateLimit,
  limitSpent,
} from './pull-reads';

type Fetch = Argo['fetch'];

type Reply = NonNullable<Awaited<ReturnType<Fetch>>>;

type Source = Pick<Argo, 'fetch' | 'process' | 'settings'>;

const timeoutMs = 8_000;

const httpHeaders = /^HTTP\/\S+ (200)[^\r\n]*\r?\n[\s\S]*?\r?\n\r?\n/;

// The status line and headers of any answer `gh api --include` printed, successful or not.
const anyHeaders = /^HTTP\/\S+ (\d{3})[^\r\n]*\r?\n([\s\S]*?)\r?\n\r?\n/;

const secondMs = 1_000;

// How long the CLI rests when GitHub says its limit is spent but not until when; core's fetch waits as long.
const defaultBackoffMs = 60_000;

// The status and headers of one answer the CLI printed.
type ResponseHead = { status: number; headers: Map<string, string> };

function responseHeadOf(stdout: string): ResponseHead | undefined {
  const match = anyHeaders.exec(stdout);

  if (!match) return undefined;

  const headers = new Map(
    (match[2] ?? '').split(/\r?\n/).flatMap((line): [string, string][] => {
      const colon = line.indexOf(':');

      return colon > 0
        ? [
            [
              line.slice(0, colon).trim().toLowerCase(),
              line.slice(colon + 1).trim(),
            ],
          ]
        : [];
    }),
  );

  return { status: Number(match[1]), headers };
}

const spentIn = ({ status, headers }: ResponseHead): boolean =>
  limitSpent(status, (name) => headers.get(name));

const secondsOf = (value: string | undefined): number | undefined => {
  const seconds = value?.trim() ? Number(value) : Number.NaN;

  return Number.isFinite(seconds) ? Math.max(seconds, 0) : undefined;
};

// When the CLI may ask again: `retry-after` first, then the reset while it is ahead, then a minute.
function reopensAt({ headers }: ResponseHead, now: number): number {
  const after = secondsOf(headers.get('retry-after'));

  if (after !== undefined) return now + after * secondMs;

  const reset = secondsOf(headers.get('x-ratelimit-reset'));

  return reset !== undefined && reset * secondMs > now
    ? reset * secondMs
    : now + defaultBackoffMs;
}

// Return a reply only after gh has a complete, successful HTTP response.
function replyOf(stdout: string): Reply | undefined {
  const headers = httpHeaders.exec(stdout);

  if (!headers) return undefined;

  const body = stdout.slice(headers[0].length);

  try {
    const json: Json = JSON.parse(body);

    return {
      body,
      ok: true,
      status: Number(headers[1]),
      statusText: 'OK',
      headers: {},
      truncated: false,
      text: async () => body,
      json: async () => json,
    };
  } catch {
    return undefined;
  }
}

// Until when the CLI rests because GitHub said the rate limit is spent; every read before then skips it.
type Rest = { until: number };

// What the CLI answered: GitHub's reply, or why it gave none, said to the person when the Account was refused too.
type CliRead = { reply: Reply } | { reason: string };

function messageOf(body: string): string | undefined {
  try {
    const message = valueAt(JSON.parse(body), ['message']);

    return typeof message === 'string' ? message : undefined;
  } catch {
    return undefined;
  }
}

// GitHub's own words in a refusal the CLI printed, or the first line `gh` wrote of its own.
function refusedBecause(stdout: string, stderr: string): string {
  const head = responseHeadOf(stdout);

  if (!head) {
    const said = stderr.trim().split(/\r?\n/)[0]?.trim();

    return said ? `it failed: ${said}` : 'it failed without saying why';
  }

  const message = messageOf(stdout.replace(anyHeaders, ''));
  const answer = message ? `${head.status}: ${message}` : String(head.status);

  return `its login was refused (${answer})`;
}

const restingReason = 'GitHub says its rate limit is spent';

async function read(
  { process }: Pick<Source, 'process'>,
  rest: Rest,
  endpoint: string,
): Promise<CliRead> {
  if (Date.now() < rest.until) return { reason: restingReason };

  const result = await process
    .run(
      [
        'gh',
        'api',
        '--hostname',
        'github.com',
        '--method',
        'GET',
        '--include',
        '--',
        endpoint,
      ],
      { env: { GH_PROMPT_DISABLED: '1' }, timeoutMs },
    )
    .catch(String);

  if (typeof result === 'string')
    return { reason: `it could not run: ${result}` };

  if (result.timedOut)
    return {
      reason: `it did not answer within ${timeoutMs / secondMs} seconds`,
    };

  if (result.truncated) return { reason: 'its answer was too long to read' };

  const head = responseHeadOf(result.stdout);

  if (head && spentIn(head)) rest.until = reopensAt(head, Date.now());

  if (result.exitCode !== 0)
    return { reason: refusedBecause(result.stdout, result.stderr) };

  const reply = replyOf(result.stdout);

  return reply ? { reply } : { reason: 'its answer could not be read' };
}

const replyOrNothing = (read: CliRead): Reply | undefined =>
  'reply' in read ? read.reply : undefined;

// The Account's refusal, told why the CLI could not read either.
const withReason = (reply: Reply, read: CliRead): Reply =>
  'reply' in read
    ? read.reply
    : {
        ...reply,
        headers: { ...reply.headers, [cliReasonHeader]: read.reason },
      };

const forbiddenStatus = 403;

const notFoundStatus = 404;

/*
 * A refusal the Account's login can give for a repository the CLI's login may still see: an organization that has not
 * approved Argo's app answers 403, or 404 to hide the repository. A spent rate limit is no such refusal, and is left to
 * the fetch gate that honours `retry-after` and `x-ratelimit-reset`.
 */
const refusedToAccount = (reply: Reply): boolean =>
  (reply.status === forbiddenStatus || reply.status === notFoundStatus) &&
  !isRateLimit(reply);

const okStatus = 200;

// Never shown: a GraphQL answer that is not one leaves the REST refusal standing.
const invalidGraphql = 'GitHub returned an invalid GraphQL answer.';

// GitHub's secondary limits answer 403 and say so only in the body, without the headers a spent primary limit sends.
const secondaryLimit = /secondary rate limit/i;

const limited = (reply: Reply): boolean =>
  isRateLimit(reply) ||
  (reply.status === forbiddenStatus && secondaryLimit.test(reply.body));

const okReply = (reply: Reply, json: Json): Reply => {
  const body = JSON.stringify(json);

  return {
    ...reply,
    body,
    headers: {},
    text: async () => body,
    json: async () => json,
  };
};

/*
 * The same read through GraphQL, which keeps its own rate limit, answered in the REST shape; nothing when only REST has
 * the read or GraphQL could not answer either, so the REST refusal stands. Core's fetch keeps the REST origin closed
 * until its reset, so each read meanwhile comes here without asking REST, and REST is asked again, conditionally, after.
 */
async function overGraphql(
  fetch: Fetch,
  endpoint: string,
  projectId: string,
): Promise<Reply | undefined> {
  const read = graphqlReadOf(endpoint);

  if (!read) return undefined;

  const reply = await fetch(...graphql(read.query, read.variables, projectId));

  if (reply?.status !== okStatus) return undefined;

  try {
    const json = read.restOf(dataOf(reply.body, invalidGraphql));

    return json === undefined ? undefined : okReply(reply, json);
  } catch {
    return undefined;
  }
}

// The Account's own read, through GraphQL when its REST limit refused it.
async function accountRead(
  fetch: Fetch,
  [url, init]: Parameters<Fetch>,
): ReturnType<Fetch> {
  const reply = await fetch(url, init);
  const endpoint = url.slice(`https://${githubHost}/`.length);

  return reply && init?.projectId && limited(reply)
    ? ((await overGraphql(fetch, endpoint, init.projectId)) ?? reply)
    : reply;
}

/*
 * Every GitHub REST read of the Plugin goes through this one transport: each `GET` of api.github.com, a repository's or
 * the signed-in login's alike, so no read is left on an Account the CLI could stand in for. "Prefer GitHub CLI for
 * reads" makes the CLI's login the first to try; the CLI is also tried, whatever the setting, once the Account's login
 * was refused, and a refusal both gave says why the CLI failed. While GitHub says the CLI's limit is spent, reads skip
 * `gh` and go straight to the Project Account, whose fetch keeps its own rest. GraphQL and writes stay on the Account.
 * A read the Account's REST limit refused is read through GraphQL instead, when GraphQL has it.
 */
export function githubReadFetch(argo: Source): Fetch {
  const rest: Rest = { until: 0 };

  return async (url, init) => {
    const root = `https://${githubHost}/`;

    if (init?.method !== 'GET' || !url.startsWith(root))
      return argo.fetch(url, init);

    const endpoint = url.slice(root.length);
    const preferred = (await argo.settings.get('prefer-github-cli')) === true;
    const first = preferred ? await read(argo, rest, endpoint) : undefined;
    const firstReply = first && replyOrNothing(first);

    if (firstReply) return firstReply;

    const reply = await accountRead(argo.fetch, [url, init]);

    if (!reply || !refusedToAccount(reply)) return reply;

    return withReason(reply, first ?? (await read(argo, rest, endpoint)));
  };
}
