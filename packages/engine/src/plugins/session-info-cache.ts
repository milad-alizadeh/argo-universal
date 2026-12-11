import { LRUCache } from 'lru-cache';

// An Agent or a person can switch the Checkout's branch outside Argo.
export const sessionInfoKeptMs = 30_000;

const checkoutLimit = 256;

type Lookup<Checkout, Info> = {
  checkout: Checkout;
  checkoutKey: string;
  build: (checkout: Checkout) => Promise<Info>;
};

type Answer<Info> = { checkoutKey: string; info: Info };

export class SessionInfoCache<Checkout extends object, Info> {
  /*
   * A caller can join a pending read after LRU eviction, until the read
   * settles or the Session switches Checkouts.
   */
  private readonly pending = new Map<
    string,
    { checkoutKey: string; answer: Promise<Answer<Info>> }
  >();

  private readonly kept: LRUCache<string, Answer<Info>, Lookup<Checkout, Info>>;

  constructor(now: () => number = Date.now) {
    this.kept = new LRUCache({
      max: checkoutLimit,
      ttl: sessionInfoKeptMs,
      ttlResolution: 0,
      // The cache reserves zero as the start time of a value without a TTL.
      perf: { now: (): number => now() + 1 },
      ignoreFetchAbort: true,
      fetchMethod: async (
        _sessionId,
        _stale,
        { context: { checkout, checkoutKey, build } },
      ): Promise<Answer<Info>> => ({
        checkoutKey,
        info: await build(checkout),
      }),
    });
  }

  async read(
    sessionId: string,
    checkout: Checkout | undefined,
    build: Lookup<Checkout, Info>['build'],
  ): Promise<Info | null> {
    if (checkout === undefined) return this.forget(sessionId);

    const checkoutKey = JSON.stringify(checkout);
    const pending = this.pending.get(sessionId);

    if (pending?.checkoutKey === checkoutKey)
      return (await pending.answer).info;

    const kept = this.kept.get(sessionId);

    if (
      kept?.checkoutKey === checkoutKey &&
      this.kept.getRemainingTTL(sessionId) > 0
    ) {
      return kept.info;
    }

    return this.fetch(sessionId, { checkout, checkoutKey, build });
  }

  private forget(sessionId: string): null {
    this.pending.delete(sessionId);
    this.kept.delete(sessionId);

    return null;
  }

  private async fetch(
    sessionId: string,
    context: Lookup<Checkout, Info>,
  ): Promise<Info> {
    this.kept.delete(sessionId);

    const answer = this.kept.forceFetch(sessionId, { context });
    const lookup = { checkoutKey: context.checkoutKey, answer };

    this.pending.set(sessionId, lookup);

    try {
      return (await answer).info;
    } finally {
      if (this.pending.get(sessionId) === lookup)
        this.pending.delete(sessionId);
    }
  }
}
