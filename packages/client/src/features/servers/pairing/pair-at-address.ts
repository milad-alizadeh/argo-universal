import type { ServerAddress } from '#features/connection';
import { refusalOutcome } from './pair-with-invite';
import type { TypedDeps } from './pair-with-typed-code';
import {
  connectionFailure,
  Refused,
  type TypedOutcome,
  verdict,
} from './typed-verdict';

// A typed address is the only Server to ask. The key exchange proves it knows the code before the handshake spends it.
export async function pairAtAddress(
  ticket: string,
  address: ServerAddress,
  deps: TypedDeps,
): Promise<TypedOutcome> {
  try {
    const key = await deps.requestKey(address, ticket, { signal: deps.signal });

    return spendTicket({ address, ticket, key }, deps);
  } catch (cause) {
    const refused = Refused.safeParse(cause);

    return refused.success
      ? verdict([{ kind: 'refused', refusal: refused.data.refusal }])
      : connectionFailure(cause);
  }
}

interface DirectTicket {
  address: ServerAddress;
  ticket: string;
  key: string;
}

async function spendTicket(
  { address, ticket, key }: DirectTicket,
  deps: TypedDeps,
): Promise<TypedOutcome> {
  const name = address.host;

  if (deps.signal?.aborted) return { kind: 'not-found' };
  deps.onFound?.(name);

  try {
    await deps.pair({ ...address, serverPublicKey: key }, ticket, {
      signal: deps.signal,
      onReached: deps.onReached,
    });

    return { kind: 'paired', server: { name, key, address } };
  } catch (cause) {
    const refusal = refusalOutcome(cause);

    return refusal && refusal.kind !== 'failed'
      ? refusal
      : connectionFailure(cause);
  }
}
