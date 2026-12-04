import { describe, expect, it } from 'vitest';
import { serverStateLabel, serverStateTone } from './server-state-presentation';

describe('Server connection status', () => {
  it('describes the state of each Connection', () => {
    expect(serverStateLabel('connected')).toBe('Connected');
    expect(serverStateLabel('unreachable')).toBe('Not found on this network');
    expect(serverStateLabel('not-allowed')).toBe('Needs pairing again');
    expect(serverStateTone('connected')).toBe('success');
    expect(serverStateTone('unreachable')).toBe('muted');
    expect(serverStateTone('not-allowed')).toBe('danger');
  });
});
