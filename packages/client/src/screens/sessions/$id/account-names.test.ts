import type { AgentAccount } from '@repo/contracts';
import { expect, it } from 'vitest';
import { accountNames } from './account-names';

const read = (
  account: AgentAccount['account'],
  state: AgentAccount['state'] = 'authenticated',
): AgentAccount => ({
  agent: 'claude',
  state,
  account,
  signOut: true,
  runningSessions: 0,
});

it('names the email, with the plan beneath', () => {
  expect(
    accountNames(read({ label: 'Claude Team', email: 'you@work.com' })),
  ).toEqual({ name: 'you@work.com', plan: 'Claude Team' });
});

it('names the organization when there is no email', () => {
  expect(
    accountNames(read({ label: 'Claude Team', organization: 'Arena' })),
  ).toEqual({ name: 'Arena', plan: 'Claude Team' });
});

it('names the plan alone when the Agent names nothing else', () => {
  expect(accountNames(read({ label: 'Claude Pro' }))).toEqual({
    name: 'Claude Pro',
  });
});

it('has no names for an unknown or missing account', () => {
  expect(
    accountNames(read({ label: 'Claude Pro' }, 'unknown')),
  ).toBeUndefined();
  expect(
    accountNames({ ...read({ label: 'Claude Pro' }), account: undefined }),
  ).toBeUndefined();
  expect(accountNames()).toBeUndefined();
});
