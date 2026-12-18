import type { ComponentProps } from 'react';
import { UsageControl } from './usage-control';

type UsageControlProps = ComponentProps<typeof UsageControl>;

// The rows the control draws, most used first, as the Session page's limits read.
const limits: UsageControlProps['usage']['limits'] = [
  {
    label: '5-hour limit',
    usedPercent: 54,
    resets: 'Resets in 2h 14m',
    window: 'five_hour',
  },
  {
    label: 'Weekly limit',
    usedPercent: 31,
    resets: 'Resets in 3d 4h',
    window: 'week',
  },
  { label: 'Monthly extra usage', usedPercent: 12, window: 'month' },
];

// A fixture stays plain data, so Manage does nothing here.
const manage = (): void => {};

const signInWithAnotherAccount = (): void => {};

const accountLine = {
  name: 'you@work.com',
  plan: 'Claude Max',
  onManage: manage,
};

// The limits name the Agent account they count against.
export const account = {
  usage: { limits, account: accountLine },
  disabled: false,
  wide: true,
} satisfies UsageControlProps;

// Manage can sign the next Sessions in with another account.
export const anotherAccount = {
  usage: {
    limits,
    account: {
      ...accountLine,
      onSignInWithAnotherAccount: signInWithAnotherAccount,
    },
  },
  disabled: false,
  wide: true,
} satisfies UsageControlProps;
