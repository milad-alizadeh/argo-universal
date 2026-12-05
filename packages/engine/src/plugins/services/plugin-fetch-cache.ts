import { createHash } from 'node:crypto';
import type { FetchReply } from '@repo/contracts/plugins/argo-calls';
import type { PluginClock } from '../clock';
import type { Hop } from './plugin-fetch-response';
import { HostSlots } from './plugin-host-slots';
import { RateBudget } from './plugin-rate-budget';
import { lower, rateLimited, refusal, reopensAt } from './plugin-rate-limit';

export { concurrentPerHostLimit } from './plugin-host-slots';

// One reply as `argo.fetch` hands it back.
type Send = (hop: Hop) => Promise<FetchReply>;

// An origin that said it was rate-limited: when it reopens, and when a call last ran into that.
type Closed = { until: number; touched: number };

type Kept = { validators: Record<string, string>; reply: FetchReply };

// The replies a service sent the Plugin: `paid` spent its rate limit, `free` were 304s that did not.
export type ReplyCounts = { paid: number; free: number };

// Enough for every pull request, Check list and page a Plugin reads at once; the oldest goes first past it.
export const keptRepliesLimit = 500;

// And at most this much body in all, 32 MiB, since one reply may be as large as a fetch reads.
export const keptBytesLimit = 33_554_432;

const okStatus = 200;

const notModifiedStatus = 304;

const credentialHeaders = ['authorization', 'cookie', 'proxy-authorization'];

const validatorHeaders = [
  ['etag', 'if-none-match'],
  ['last-modified', 'if-modified-since'],
] as const;

const digest = (parts: readonly unknown[]): string =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex');

const sortedHeaders = (hop: Hop): [string, string][] =>
  Object.entries(lower(hop.headers)).sort(([a], [b]) => a.localeCompare(b));

// A reply belongs to the exact request that asked it, credential included, so one person's answer never reaches another.
const replyKey = (hop: Hop): string =>
  digest([hop.method, hop.url.href, sortedHeaders(hop)]);

const credentialOf = (hop: Hop): string[] => {
  const headers = lower(hop.headers);

  const names = hop.accountHeader
    ? [hop.accountHeader.toLowerCase()]
    : credentialHeaders;

  return names.map((name) => headers[name] ?? '');
};

// A rate limit is the service's for one caller: one origin, one credential.
const gateKey = (hop: Hop): string =>
  digest([hop.url.origin, credentialOf(hop)]);

// The first segment of a request's path, such as `repos` or `graphql`, which names the limit it spends once one says.
const areaOf = (hop: Hop): string => hop.url.pathname.split('/')[1] ?? '';

// The key of one limit of one gate; the empty resource is the whole origin's, for a refusal that names no limit.
const limitKey = (gate: string, resource = ''): string => `${gate} ${resource}`;

// The limit a reply named, such as GitHub's `core` or `graphql`; empty for a service that names none.
const resourceOf = (reply: FetchReply): string =>
  lower(reply.headers)['x-ratelimit-resource'] ?? '';

const isGet = (hop: Hop): boolean => hop.method === 'GET';

// The Plugin asked conditionally itself, so the 304 is its own to read.
const asksConditionally = (hop: Hop): boolean => {
  const headers = lower(hop.headers);

  return validatorHeaders.some(([, ask]) => ask in headers);
};

const validatorsOf = (reply: FetchReply): Record<string, string> => {
  const headers = lower(reply.headers);

  return Object.fromEntries(
    validatorHeaders.flatMap(([given, ask]) => {
      const value = headers[given];

      return value ? [[ask, value]] : [];
    }),
  );
};

const keepable = (reply: FetchReply): boolean =>
  reply.status === okStatus &&
  !reply.truncated &&
  Object.keys(validatorsOf(reply)).length > 0;

const withValidators = (hop: Hop, kept: Kept | undefined): Hop =>
  kept ? { ...hop, headers: { ...hop.headers, ...kept.validators } } : hop;

/*
 * What `argo.fetch` keeps between one Plugin's calls, so a Plugin that reads the plain way is cheap on the services it
 * reads (#2197). A GET that came back with an `etag` or `last-modified` is asked again conditionally, and a 304 answers
 * what was kept. A rate-limited answer closes that origin for that credential until it resets: until then nothing is
 * sent, and each call answers 429 with the time left. When the answer names its limit (`x-ratelimit-resource`), only
 * the paths that spend that limit close, so a service with separate limits, such as GitHub's REST `core` and its
 * `graphql`, still answers through the other.
 */
export class PluginFetchCache {
  private readonly replies = new Map<string, Kept>();
  private readonly closed = new Map<string, Closed>();
  // The limit each area of each gate last said it spends.
  private readonly resources = new Map<string, string>();
  private readonly slots = new HostSlots();
  private readonly budget;
  private readonly counts: ReplyCounts = { paid: 0, free: 0 };
  private keptBytes = 0;

  constructor(private readonly clock: Pick<PluginClock, 'now'>) {
    this.budget = new RateBudget(clock);
  }

  fetch(hop: Hop, send: Send): Promise<FetchReply> {
    const gate = gateKey(hop);
    const closed = this.closedFor(gate, hop);

    if (closed) return Promise.resolve(this.refuse(closed));

    return this.slots.run(hop.url.host, () =>
      this.sendWhileOpen(gate, hop, send),
    );
  }

  /*
   * When the limit its read ran into reopens, for the Query whose read began at `since`: the earliest reopening among
   * the Plugin's limits touched since then, whichever call of the Plugin touched it, as the cache does not know which
   * call was this Query's. A read that falls back to another limit can read again once either reopens, and a closed one
   * still answers without asking, so the earlier reopening costs nothing. A Query that failed for another reason, with
   * no limit of the Plugin closed, has none, and keeps its own backoff.
   */
  limitedUntil(since: number): number | undefined {
    const now = this.clock.now();

    const reopenings = this.closed
      .values()
      .flatMap(({ touched, until }) =>
        touched >= since && until > now ? [until] : [],
      )
      .toArray();

    return reopenings.length > 0 ? Math.min(...reopenings) : undefined;
  }

  // The smallest share of a rate limit the Plugin's calls have left, as the services last said, if any did.
  budgetLeft(): number | undefined {
    return this.budget.left();
  }

  // Every reply that reached the service since the Plugin started, paid and free alike.
  replyCounts(): ReplyCounts {
    return { ...this.counts };
  }

  // A request that waited for its turn may find the origin closed by an answer that came in meanwhile.
  private async sendWhileOpen(
    gate: string,
    hop: Hop,
    send: Send,
  ): Promise<FetchReply> {
    const closed = this.closedFor(gate, hop);

    if (closed) return this.refuse(closed);

    const reply = await this.sendKept(hop, this.noted(gate, send));

    if (rateLimited(reply))
      this.closed.set(limitKey(gate, resourceOf(reply)), {
        until: reopensAt(reply, this.clock.now()),
        touched: this.clock.now(),
      });

    return reply;
  }

  // What a closed limit answers in the service's place; the call is noted as one the limit stopped.
  private refuse(closed: Closed): FetchReply {
    const now = this.clock.now();

    closed.touched = now;

    return refusal(closed.until, now);
  }

  // The closed limit a request would spend: the whole origin's, or the one its area last said it spends.
  private closedFor(gate: string, hop: Hop): Closed | undefined {
    const resource = this.resources.get(limitKey(gate, areaOf(hop)));

    return (
      this.open(limitKey(gate)) ??
      (resource ? this.open(limitKey(gate, resource)) : undefined)
    );
  }

  private open(key: string): Closed | undefined {
    const closed = this.closed.get(key);

    if (!closed) return undefined;

    if (closed.until > this.clock.now()) return closed;

    this.closed.delete(key);

    return undefined;
  }

  // Every answer that reaches the service, a 304 too, says what its limit has left and which limit its area spends.
  private noted(gate: string, send: Send): Send {
    return async (hop) => {
      const reply = await send(hop);
      const resource = resourceOf(reply);

      this.budget.note(gate, reply);
      this.counts[reply.status === notModifiedStatus ? 'free' : 'paid'] += 1;

      if (resource) this.resources.set(limitKey(gate, areaOf(hop)), resource);

      return reply;
    };
  }

  private async sendKept(hop: Hop, send: Send): Promise<FetchReply> {
    if (!isGet(hop) || asksConditionally(hop)) return send(hop);

    const key = replyKey(hop);
    const kept = this.replies.get(key);

    return this.settle(key, kept, await send(withValidators(hop, kept)));
  }

  // A 304 answers what was kept; any other reply replaces it.
  private settle(
    key: string,
    kept: Kept | undefined,
    reply: FetchReply,
  ): FetchReply {
    if (kept && reply.status === notModifiedStatus) {
      this.keep(key, kept);

      return kept.reply;
    }

    this.remember(key, reply);

    return reply;
  }

  private remember(key: string, reply: FetchReply): void {
    if (keepable(reply))
      this.keep(key, { validators: validatorsOf(reply), reply });
    else this.forget(key);
  }

  // Kept most recently used last, so the first one is the one to drop.
  private keep(key: string, kept: Kept): void {
    this.forget(key);
    this.replies.set(key, kept);
    this.keptBytes += kept.reply.body.length;

    for (const oldest of this.replies.keys()) {
      if (this.withinLimits()) break;
      this.forget(oldest);
    }
  }

  private withinLimits(): boolean {
    return (
      this.replies.size <= keptRepliesLimit && this.keptBytes <= keptBytesLimit
    );
  }

  private forget(key: string): void {
    this.keptBytes -= this.replies.get(key)?.reply.body.length ?? 0;
    this.replies.delete(key);
  }
}
