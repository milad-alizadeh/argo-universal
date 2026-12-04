import { expect, it } from 'vitest';
import { dataOf, refusalOf } from './pull-graphql';

// GitHub's refusals name the type and then the object, and both come out as "Pull request".
const refusal = JSON.stringify({
  errors: [{ message: 'Pull request Pull request is in dirty status' }],
});

it('says a GitHub refusal without its doubled "Pull request"', () => {
  expect(() => dataOf(refusal, 'invalid')).toThrow(
    new Error('Pull request is in dirty status'),
  );
  expect(refusalOf(refusal)).toBe('Pull request is in dirty status');
});
