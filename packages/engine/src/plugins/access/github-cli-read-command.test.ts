import { expect, it } from 'vitest';
import { checkGitHubCliRead } from './github-cli-read-command';

const command = [
  'gh',
  'api',
  '--hostname',
  'github.com',
  '--method',
  'GET',
  '--include',
  '--',
];

const refusal =
  'This GitHub CLI command must read a repository or the signed-in account.';

// Every endpoint the GitHub Plugin reads, so none of them is refused the CLI while the others take it.
it.each([
  'user',
  'repos/owner/repository',
  'repos/owner/repository/pulls?head=owner%3Afeature-12&state=all&per_page=100',
  'repos/owner/repository/pulls?head=owner%3Afix(example)!&state=all',
  'repos/owner/repository/pulls/12',
  'repos/owner/repository/pulls/12/files?per_page=100&page=2',
  'repos/owner/repository/pulls/12/comments?per_page=100&page=1',
  'repos/owner/repository/commits/abcdef0/check-runs?per_page=100',
  'repos/owner/repository/actions/runs?event=pull_request&status=success&created=2026-11-01..2026-12-01&per_page=30',
  'repos/owner/repository/actions/runs/123/attempts/1/jobs?per_page=100',
])('allows the fixed read command for %s', (endpoint) => {
  expect(() => checkGitHubCliRead([...command, endpoint])).not.toThrow();
});

it.each([
  'https://other.example/repos/owner/repository',
  '--input=/tmp/file',
  'repos/owner/repository/../../user',
  'repos/owner/repository/pulls/../../../user',
  'repos/owner/repository/./pulls',
  'repos/owner/../pulls',
  'repos/owner/repository/pulls?a=b?c=d',
  'repos/owner/repository/pulls?a=b c',
  'users/owner',
  'user/repos',
  'graphql',
])('refuses the fixed read command for %s', (endpoint) => {
  expect(() => checkGitHubCliRead([...command, endpoint])).toThrow(refusal);
});

it('refuses a second endpoint after the first', () => {
  expect(() =>
    checkGitHubCliRead([...command, 'user', 'repos/owner/repository']),
  ).toThrow(refusal);
});
