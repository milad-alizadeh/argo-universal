import { expect, it } from 'vitest';
import type { ContentBlock } from '../feed/content-block';
import { mustStartOwnTurn } from './prompt-steering';

const text = (text: string): ContentBlock[] => [{ type: 'text', text }];

const session = { type: 'session' as const, sessionId: 's', title: 'Source' };

it('lets the person steer their own Prompt, even a native command', () => {
  expect(mustStartOwnTurn({ prompt: text('Fix it') })).toBe(false);
  expect(mustStartOwnTurn({ prompt: text('/implement x') })).toBe(false);
});

it('lets an Agent steer plain text', () => {
  expect(mustStartOwnTurn({ prompt: text('Fix it'), sender: session })).toBe(
    false,
  );
});

it('keeps a skill’s Prompt, a delegated result and an Agent’s native command out of a running Turn', () => {
  expect(
    mustStartOwnTurn({
      prompt: text('Fix it'),
      sender: {
        type: 'skill',
        title: 'Confirmed skill',
        offerId: 'o',
        sessionId: 's',
        originTurnId: 't',
      },
    }),
  ).toBe(true);
  expect(
    mustStartOwnTurn({
      prompt: text('Result'),
      sender: { ...session, delegatedResult: ['r'] },
    }),
  ).toBe(true);
  expect(
    mustStartOwnTurn({ prompt: text('/implement x'), sender: session }),
  ).toBe(true);
});
