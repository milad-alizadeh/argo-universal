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
  // LRU eviction drops a retained value, while callers can still join its
  // current read until it settles or the Session switches Checkouts.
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
    if (checkout === undefined) {
      this.pending.delete(sessionId);
      this.kept.delete(sessionId);

      return null;
    }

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

    this.kept.delete(sessionId);

    const answer = this.kept.forceFetch(sessionId, {
      context: { checkout, checkoutKey, build },
    });
    const lookup = { checkoutKey, answer };

    this.pending.set(sessionId, lookup);

    try {
      return (await answer).info;
    } finally {
      if (this.pending.get(sessionId) === lookup)
        this.pending.delete(sessionId);
    }
  }
}
