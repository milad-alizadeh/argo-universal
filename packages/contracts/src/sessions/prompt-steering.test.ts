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

it('keeps a skill’s Prompt out of a running Turn', () => {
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
});

it('keeps a delegated result out of a running Turn', () => {
  expect(
    mustStartOwnTurn({
      prompt: text('Result'),
      sender: { ...session, delegatedResult: ['r'] },
    }),
  ).toBe(true);
});

it('keeps an Agent’s native command out of a running Turn', () => {
  expect(
    mustStartOwnTurn({ prompt: text('/implement x'), sender: session }),
  ).toBe(true);
});

it('lets a Plugin’s plain text steer', () => {
  expect(
    mustStartOwnTurn({
      prompt: text('Fix it'),
      sender: { type: 'plugin', pluginId: 'p', title: 'Plugin' },
    }),
  ).toBe(false);
});
