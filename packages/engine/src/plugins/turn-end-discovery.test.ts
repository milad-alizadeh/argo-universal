import { expect, it, vi } from 'vitest';
import {
  discoverPullRequests,
  type ShowGitHubNotice,
} from './turn-end-discovery';

const turn = { sessionId: 'session', projectId: 'project' };

it.each([
  { result: 'unavailable', signIn: true, expected: true },
  { result: 'unavailable', signIn: false, expected: false },
  { result: 'no-match', signIn: false, expected: false },
])(
  'reports a sign-in failure only for $result with signIn=$signIn',
  async ({ result, signIn, expected }) => {
    const unavailable = vi.fn<ShowGitHubNotice>();

    const operations = {
      rows: async (): Promise<{ id: string }[]> => [{ id: 'github.discover' }],
      run: async (): Promise<{ result: string; signIn: boolean }> => ({
        result,
        signIn,
      }),
    };

    await discoverPullRequests({ home: '', operations, unavailable }, turn);

    expect(
      unavailable.mock.calls.map(([id, notice]) => [id, notice.kind]),
    ).toEqual(expected ? [[turn.sessionId, 'sign-in']] : []);
  },
);

it('surfaces the access message when discovery cannot read the Project repository', async () => {
  const unavailable = vi.fn<ShowGitHubNotice>();

  const message =
    'Review or extend GitHub access for owner in Settings › Accounts.';

  await discoverPullRequests(
    {
      home: '',
      operations: {
        rows: async () => [{ id: 'github.discover' }],
        run: async () => ({
          result: 'unavailable',
          signIn: false,
          access: true,
          message,
        }),
      },
      unavailable,
    },
    turn,
  );

  expect(unavailable).toHaveBeenCalledExactlyOnceWith(turn.sessionId, {
    kind: 'access',
    title: 'GitHub access required',
    description: message,
  });
});
