import type { AgentDetailViewProps } from './agent-detail-view';

type AgentFixture = AgentDetailViewProps['agent'];

export const agentWithEnvironment = {
  status: 'loaded',
  env: {
    CLAUDE_CODE_ENABLE_TODO_TOOLS: '1',
    HTTPS_PROXY: 'http://proxy.example.com:8080',
  },
} satisfies AgentFixture;

export const agentWithoutEnvironment = {
  status: 'loaded',
  env: {},
} satisfies AgentFixture;

type AccountFixture = Pick<
  NonNullable<AgentDetailViewProps['account']>,
  'account' | 'serverName'
>;

const panel = { serverName: 'Studio Mac' };

const reported = {
  agent: 'mock',
  signOut: true,
  cli: 'mock-cli',
  canSwitch: false,
  sharesCliSignIn: true,
  runningSessions: 0,
};

export const signedInAccount = {
  ...panel,
  account: {
    ...reported,
    state: 'authenticated',
    account: {
      label: 'Claude Max',
      email: 'you@work.com',
      organization: 'Work Ltd',
    },
    runningSessions: 2,
    canSwitch: true,
  },
} satisfies AccountFixture;

export const signInMethods = {
  kind: 'authenticate' as const,
  agentName: 'Claude Agent',
  methods: [
    { id: 'subscription', name: 'Claude subscription' },
    { id: 'console', name: 'Anthropic Console' },
  ],
  pending: false,
};

export const signedOutAccount = {
  ...panel,
  account: { ...reported, state: 'unauthenticated' },
} satisfies AccountFixture;

// No `auth.status`: only the advertised Sign out.
export const unreportedAccount = {
  ...panel,
  account: reported,
} satisfies AccountFixture;
