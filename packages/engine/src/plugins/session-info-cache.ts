import { LRUCache } from 'lru-cache';

// An Agent or a person can switch the Checkout's branch outside Argo.
export const sessionInfoKeptMs = 30_000;

const checkoutLimit = 256;

type Lookup<Checkout, Info> = {
  checkout: Checkout;
  build: (checkout: Checkout) => Promise<Info>;
};

export class SessionInfoCache<Checkout extends object, Info> {
  private readonly keys = new LRUCache<string, string>({ max: checkoutLimit });

  private readonly kept: LRUCache<
    string,
    { info: Info },
    Lookup<Checkout, Info>
  >;

  constructor(now: () => number = Date.now) {
    this.kept = new LRUCache({
      max: checkoutLimit,
      ttl: sessionInfoKeptMs,
      ttlResolution: 0,
      // The cache reserves zero as the start time of a value without a TTL.
      perf: { now: (): number => now() + 1 },
      ignoreFetchAbort: true,
      fetchMethod: async (
        _key,
        _stale,
        { context: { checkout, build } },
      ): Promise<{ info: Info }> => ({
        info: await build(checkout),
      }),
    });
  }

  async read(
    sessionId: string,
    checkout: Checkout | undefined,
    build: Lookup<Checkout, Info>['build'],
  ): Promise<Info | null> {
    const key = checkout && JSON.stringify([sessionId, checkout]);
    const previous = this.keys.get(sessionId);

    if (previous && previous !== key) this.kept.delete(previous);

    if (key === undefined || checkout === undefined) {
      this.keys.delete(sessionId);

      return null;
    }

    this.keys.set(sessionId, key);

    const { info } = await this.kept.forceFetch(key, {
      context: { checkout, build },
      forceRefresh: this.kept.getRemainingTTL(key) === 0,
    });

    return info;
  }
}
