import { TRPCClientError } from '@trpc/client';
import { describe, expect, it } from 'vitest';
import {
  connectionLostMessage,
  failureMessage,
  subscriptionFailure,
} from './connection-failure';

const dropped = new TRPCClientError('WebSocket closed');

const answered = TRPCClientError.from({
  error: {
    code: -32603,
    message: 'No Run Configuration named web',
    data: { code: 'INTERNAL_SERVER_ERROR', httpStatus: 500 },
  },
});

describe('subscriptionFailure', () => {
  it('shows no failure while tRPC reconnects the subscription', () => {
    expect(subscriptionFailure({ status: 'connecting', error: dropped })).toBe(
      null,
    );
  });

  it('keeps the failure of a subscription the Server ended', () => {
    expect(subscriptionFailure({ status: 'error', error: answered })).toBe(
      answered,
    );
  });

  it('shows no failure for a live subscription', () => {
    expect(subscriptionFailure({ status: 'pending', error: null })).toBe(null);
  });
});

describe('failureMessage', () => {
  it('says the Connection was lost for a call the Server never answered', () => {
    expect(failureMessage(dropped)).toBe(connectionLostMessage);
  });

  it("keeps the Server's words for a call it answered", () => {
    expect(failureMessage(answered)).toBe('No Run Configuration named web');
  });

  it('keeps the words of any other error', () => {
    expect(failureMessage(new Error('Not allowed'))).toBe('Not allowed');
  });
});
