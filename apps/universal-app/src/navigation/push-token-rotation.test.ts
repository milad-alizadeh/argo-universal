import { expect, test } from 'vitest';
import { tokenRotation } from './push-token-rotation';

const token = 'ExponentPushToken[a]';

const rotatedToken = 'ExponentPushToken[b]';

test('the first token announced is not a rotation, because a reading announced it', () => {
  expect(tokenRotation().notice(token)).toBe(false);
});

test('the token held announced again is not a rotation', () => {
  const rotation = tokenRotation();

  rotation.notice(token);

  expect(rotation.notice(token)).toBe(false);
});

test('a token that differs from the one held is a rotation', () => {
  const rotation = tokenRotation();

  rotation.notice(token);

  expect(rotation.notice(rotatedToken)).toBe(true);
});

test('the rotated token becomes the one held', () => {
  const rotation = tokenRotation();

  rotation.notice(token);
  rotation.notice(rotatedToken);

  expect(rotation.notice(rotatedToken)).toBe(false);
});
