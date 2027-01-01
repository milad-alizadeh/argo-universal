// A vendor that stops answering gives the Connect up, which would otherwise hold off every other one.
const answerLimitMs = 30_000;

/*
 * A fetch that ends when the person gives the Connect up, or when the vendor takes too long, whichever part of the
 * sign-in it is for.
 */
export const abandonable =
  (
    fetch: typeof globalThis.fetch,
    cancelled: AbortSignal,
  ): typeof globalThis.fetch =>
  (input, init) => {
    const signals = [cancelled, AbortSignal.timeout(answerLimitMs)];

    if (init?.signal) signals.push(init.signal);

    return fetch(input, { ...init, signal: AbortSignal.any(signals) });
  };
