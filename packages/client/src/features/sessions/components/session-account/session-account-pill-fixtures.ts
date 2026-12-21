import type { SessionAccountPillProps } from './session-account-pill';

export const namedAccount = {
  name: 'you@work.example (Company)',
} satisfies SessionAccountPillProps['account'];

export const unnamedAccount = {
  name: null,
} satisfies SessionAccountPillProps['account'];
