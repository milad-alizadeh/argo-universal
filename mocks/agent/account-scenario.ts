import type { AuthStatusResponse } from '@agentclientprotocol/sdk/unstable';
import {
  scriptedInitialization,
  type ScriptedScenario,
} from './scripted-scenario.ts';

export const signedInAs = (
  label: string,
  email: string,
): AuthStatusResponse => ({
  state: 'authenticated',
  accounts: [{ label, email, active: true }],
});

type AccountScenario = Pick<ScriptedScenario, 'account' | 'initialize'>;

// An Agent that reports its account and can sign out.
export const scriptedAccount = (
  status: AuthStatusResponse,
  auth: { status?: object; logout?: object } = { status: {}, logout: {} },
): AccountScenario & Required<Pick<ScriptedScenario, 'account'>> => ({
  account: { status },
  initialize: {
    ...scriptedInitialization,
    agentCapabilities: { ...scriptedInitialization.agentCapabilities, auth },
    authMethods: [{ id: 'sign-in', name: 'Sign in' }],
  },
});
