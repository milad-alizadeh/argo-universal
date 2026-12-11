import { describe, expect, it } from 'vitest';
import { agentAccessLoadState } from './agent-access-load-state';

const loadedQuery = {
  data: { enabled: true },
  isError: false,
  refetch: (): void => {},
};

describe('agentAccessLoadState', () => {
  it('keeps loaded Agent access on screen while the Connection is resuming from background', () => {
    expect(agentAccessLoadState('resuming', loadedQuery)).toEqual({
      status: 'loaded',
      enabled: true,
    });
  });

  it('shows disconnected when the Connection is offline or reconnecting', () => {
    expect(agentAccessLoadState('reconnecting', loadedQuery)).toEqual({
      status: 'disconnected',
    });
    expect(agentAccessLoadState('offline', loadedQuery)).toEqual({
      status: 'disconnected',
    });
  });
});
