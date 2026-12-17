import type { AgentAuthState } from '@repo/contracts';
import { expect, it, vi } from 'vitest';
import { type SignInActions, terminalOf } from './sign-in-terminal';

const actions = (): SignInActions => ({
  authenticate: vi.fn(),
  failure: undefined,
  cancel: vi.fn(),
  output: vi.fn(),
  input: vi.fn(),
  openPage: vi.fn(),
});

const signingIn = (url?: string): AgentAuthState => ({
  methods: [{ id: 'claude-ai-login', name: 'Claude', type: 'terminal' }],
  pending: url
    ? { methodId: 'claude-ai-login', url }
    : { methodId: 'claude-ai-login' },
});

it('opens the page the sign-in printed on this Device', () => {
  const signIn = actions();
  const page = 'https://claude.ai/oauth/authorize?z-abc';

  terminalOf(signingIn(page), signIn)?.onOpenPage?.();

  expect(signIn.openPage).toHaveBeenCalledWith(page);
});

it('offers no page before the sign-in has printed one', () => {
  expect(terminalOf(signingIn(), actions())?.onOpenPage).toBeUndefined();
});
