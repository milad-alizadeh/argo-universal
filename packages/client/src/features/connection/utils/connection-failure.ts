import { TRPCClientError } from '@trpc/client';

// A failed call or subscription: a tRPC error, or an Error a call threw.
export type CallFailure = Pick<Error, 'message'>;

export const connectionLostMessage = 'Lost the Connection to the Server.';

/*
 * A subscription's own failure. While tRPC reconnects, every subscription waits with the drop
 * as its error, and each one that starts meanwhile gets it again; the Connection banner says
 * that once, so it is no failure here.
 */
export const subscriptionFailure = <TError>(subscription: {
  status: string;
  error: TError | null;
}): TError | null =>
  subscription.status === 'connecting' ? null : subscription.error;

/*
 * The words a failed call shows. A call the Connection ended before the Server answered says
 * so, not tRPC's "WebSocket closed"; any other failure says what it says.
 */
export const failureMessage = (failure: CallFailure): string =>
  failure instanceof TRPCClientError && failure.shape === undefined
    ? connectionLostMessage
    : failure.message;
