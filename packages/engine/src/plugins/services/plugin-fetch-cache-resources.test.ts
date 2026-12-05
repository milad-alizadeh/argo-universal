import { expect, it } from 'vitest';
import { hopOf, reply, service } from './plugin-fetch-cache-fixtures';

const pullOne = '/repos/owner/name/pulls/1';

const reset = (now: number): string => String((now + 600_000) / 1000);

it('closes only the limit a refusal names, so GitHub GraphQL still answers while REST core is spent', async () => {
  const github = service();

  github.answer(reply(200, { 'x-ratelimit-resource': 'graphql' }));
  await github.fetch(hopOf('/graphql', undefined, 'POST'));
  github.answer(
    reply(403, {
      'x-ratelimit-remaining': '0',
      'x-ratelimit-reset': reset(github.clock.now()),
      'x-ratelimit-resource': 'core',
    }),
  );
  await github.fetch(hopOf(pullOne));

  github.answer(reply(200, { 'x-ratelimit-resource': 'graphql' }));
  await github.fetch(hopOf('/repos/owner/name/pulls/2'));
  await github.fetch(hopOf('/graphql', undefined, 'POST'));

  expect(github.sent.map(({ url }) => url.pathname)).toEqual([
    '/graphql',
    pullOne,
    '/graphql',
  ]);
});

it('closes the whole origin when a refusal names no limit', async () => {
  const github = service();

  github.answer(reply(429, { 'retry-after': '30' }));
  await github.fetch(hopOf(pullOne));
  await github.fetch(hopOf('/graphql', undefined, 'POST'));

  expect(github.sent).toHaveLength(1);
});

it('reopens a Query at the earliest of the limits its reads ran into', async () => {
  const github = service();
  const started = github.clock.now();

  github.answer(
    reply(429, { 'retry-after': '600', 'x-ratelimit-resource': 'core' }),
  );
  await github.fetch(hopOf(pullOne));
  github.answer(
    reply(429, { 'retry-after': '60', 'x-ratelimit-resource': 'graphql' }),
  );
  await github.fetch(hopOf('/graphql', undefined, 'POST'));

  expect(github.limitedUntil(started)).toBe(started + 60_000);
});

it('counts replies that spent the limit apart from 304s that did not', async () => {
  const github = service();

  github.answer(reply(200, { etag: '"one"' }));
  await github.fetch(hopOf(pullOne));
  github.answer(reply(304));
  await github.fetch(hopOf(pullOne));
  await github.fetch(hopOf(pullOne));

  expect(github.replyCounts()).toEqual({ paid: 1, free: 2 });
});

it('closes on a secondary-limit 403 that says so only in its body', async () => {
  const github = service();

  github.answer(
    reply(403, {}, '{"message":"You have exceeded a secondary rate limit."}'),
  );
  await github.fetch(hopOf(pullOne));
  await github.fetch(hopOf(pullOne));

  expect(github.sent).toHaveLength(1);
});

it('closes a limit on the reply that spent its last call, as GraphQL answers a spent limit with a 200', async () => {
  const github = service();

  github.answer(
    reply(200, {
      'x-ratelimit-remaining': '0',
      'x-ratelimit-reset': reset(github.clock.now()),
      'x-ratelimit-resource': 'graphql',
    }),
  );
  await github.fetch(hopOf('/graphql', undefined, 'POST'));
  await github.fetch(hopOf('/graphql', undefined, 'POST'));

  expect(github.sent).toHaveLength(1);
});
