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
  'agent.signOut': {
    id: 'agent.signOut',
    label: 'Sign out of Agent',
    icon: 'agent',
    description:
      'Sign an Agent out. This also signs out its command line program on the Server’s Device and may stop running Sessions. Fails when the Agent cannot sign out.',
    params: AgentAccountSubject,
    result: AgentAccount,
    tier: 'confirm',
    policy: 'ask',
    keywords: ['logout', 'log out', 'account', 'switch'],
  },
} as const;
