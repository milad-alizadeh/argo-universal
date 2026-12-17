import { RequestError } from '@agentclientprotocol/sdk/unstable';
import { describe, expect, it } from 'vitest';
import { promptFailureOutcome } from './prompt-outcome';

const keychain =
  "Failed to refresh OAuth token: can't save to the Keychain. If locked, run `security unlock-keychain`.";

describe('promptFailureOutcome', () => {
  it('names a full disk when the Agent could not save to the Keychain', () => {
    const outcome = promptFailureOutcome(
      false,
      RequestError.internalError(undefined, keychain),
    );

    expect(outcome.stopReason).toBe('error');
    expect(outcome.error?.message).toContain(keychain);
    expect(outcome.error?.message).toContain('disk may be full');
  });

  it('leaves any other error as the Agent wrote it', () => {
    const cause = RequestError.internalError(undefined, 'Overloaded');

    expect(promptFailureOutcome(false, cause).error?.message).toBe(
      cause.message,
    );
  });
});
