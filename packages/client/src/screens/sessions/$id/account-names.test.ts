import type { AgentAccount } from '@repo/contracts';
import { expect, it } from 'vitest';
import { accountNames } from './account-names';

const team = 'Team plan';

const pro = 'Pro plan';

const read = (
  account: AgentAccount['account'],
  state: AgentAccount['state'] = 'authenticated',
): AgentAccount => ({
  agent: 'agent-1',
  state,
  account,
  signOut: true,
  canSwitch: false,
  sharesCliSignIn: true,
  runningSessions: 0,
});

it('names the email, with the plan beneath', () => {
  expect(accountNames(read({ label: team, email: 'you@work.com' }))).toEqual({
    name: 'you@work.com',
    plan: team,
  });
});

it('names the organization when there is no email', () => {
  expect(accountNames(read({ label: team, organization: 'Arena' }))).toEqual({
    name: 'Arena',
    plan: team,
  });
});

it('names the plan alone when the Agent names nothing else', () => {
  expect(accountNames(read({ label: pro }))).toEqual({
    name: pro,
  });
});

it('has no names for an unknown or missing account', () => {
  expect(accountNames(read({ label: pro }, 'unknown'))).toBeUndefined();
  expect(
    accountNames({ ...read({ label: pro }), account: undefined }),
  ).toBeUndefined();
  expect(accountNames()).toBeUndefined();
});
