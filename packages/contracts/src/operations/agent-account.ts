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
      'New account. Every Session uses the account signed in next from its next Turn; a Turn already running finishes on its account. Does not sign out the command line program. Fails when that would stop a running Session.',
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
      'Sign an Agent out. A Session on an earlier account keeps it. Also signs out the terminal program when they share a directory, and Sessions on this account may stop. Fails when the Agent cannot sign out.',
    params: AgentAccountSubject,
    result: AgentAccount,
    tier: 'confirm',
    policy: 'ask',
    keywords: ['logout', 'log out', 'account', 'switch'],
  },
} as const;
