import type { AgentAuthState } from '@repo/contracts';
import { expect, it, vi } from 'vitest';
import type { SignInActions } from '../types/sign-in-actions';
import { terminalOf } from './sign-in-terminal';

const actions = (): SignInActions => ({
  authenticate: vi.fn<SignInActions['authenticate']>(),
  failure: undefined,
  cancel: vi.fn<SignInActions['cancel']>(),
  output: vi.fn<SignInActions['output']>(),
  input: vi.fn<SignInActions['input']>(),
  openPage: vi.fn<SignInActions['openPage']>(),
});

const methodId = 'claude-ai-login';

const signingIn = (url?: string): AgentAuthState => ({
  methods: [{ id: methodId, name: 'Claude', type: 'terminal' }],
  pending: url ? { methodId, url } : { methodId },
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
