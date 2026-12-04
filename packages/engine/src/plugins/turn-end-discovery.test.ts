import { expect, it, vi } from 'vitest';
import { discoverPullRequests } from './turn-end-discovery';

const turn = { sessionId: 'session', projectId: 'project' };

it.each([
  { result: 'unavailable', signIn: true, expected: true },
  { result: 'unavailable', signIn: false, expected: false },
  { result: 'no-match', signIn: false, expected: false },
])(
  'reports a sign-in failure only for $result with signIn=$signIn',
  async ({ result, signIn, expected }) => {
    const unavailable = vi.fn();

    const operations = {
      rows: async (): Promise<{ id: string }[]> => [{ id: 'github.discover' }],
      run: async (): Promise<{ result: string; signIn: boolean }> => ({
        result,
        signIn,
      }),
    };

    await discoverPullRequests({ home: '', operations, unavailable }, turn);

    expect(unavailable.mock.calls.map(([id, kind]) => [id, kind])).toEqual(
      expected ? [[turn.sessionId, 'sign-in']] : [],
    );
  },
);
