import { AgentAccount, AgentAccountSubject } from '../agents/account';

export const agentAccountOperations = {
  'agent.getAccount': {
    id: 'agent.getAccount',
    label: 'Read Agent account',
    icon: 'agent',
    description:
      'Read an Agent’s account. state is absent when the Agent reports none. The account is for display: never use its email as an id.',
    params: AgentAccountSubject,
    result: AgentAccount,
    tier: 'read',
    policy: 'allow',
    keywords: ['account', 'sign in', 'signed in', 'plan', 'email', 'login'],
  },
  'agent.signInWithAnotherAccount': {
    id: 'agent.signInWithAnotherAccount',
    label: 'Sign in with another account',
    icon: 'agent',
    description:
      'Sign in with another account. New Sessions use the account signed in next. A Session already running keeps the account it started with, and this does not sign out the command line program. Fails when the Agent cannot keep those Sessions on their account.',
    params: AgentAccountSubject,
    result: AgentAccount,
    tier: 'act',
    policy: 'allow',
    keywords: ['switch', 'account', 'sign in', 'login', 'another'],
  },
  'agent.signOut': {
    id: 'agent.signOut',
    label: 'Sign out of Agent',
    icon: 'agent',
    description:
      'Sign an Agent out of the account new Sessions use. A Session already on an earlier account keeps it. When the terminal program shares that directory, this also signs it out, and running Sessions may stop. Fails when the Agent cannot sign out.',
    params: AgentAccountSubject,
    result: AgentAccount,
    tier: 'confirm',
    policy: 'ask',
    keywords: ['logout', 'log out', 'account', 'switch'],
  },
} as const;
