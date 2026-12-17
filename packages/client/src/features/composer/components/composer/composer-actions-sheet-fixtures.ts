import type { ComponentProps } from 'react';
import type { ComposerActionsSheet } from './composer-actions-sheet';

type SheetProps = ComponentProps<typeof ComposerActionsSheet>;

type Usage = NonNullable<SheetProps['usage']>;

// A fixture stays plain data, so Manage does nothing here.
const manage = (): void => {};

const account = { name: 'you@work.com', plan: 'Claude Max', onManage: manage };

/*
 * The limits as the Session page sorts them, most used first. The weekly limit leads, yet the Usage row reads the
 * 5-hour limit, the shortest window.
 */
const limits: Usage['limits'] = [
  {
    label: 'Weekly limit',
    usedPercent: 71,
    resets: 'Resets in 3d 4h',
    window: 'week',
  },
  {
    label: '5-hour limit',
    usedPercent: 54,
    resets: 'Resets in 2h 14m',
    window: 'five_hour',
  },
  { label: 'Monthly extra usage', usedPercent: 12, window: 'month' },
];

const context = {
  used: 108_000,
  size: 200_000,
  breakdown: [
    { label: 'conversation', tokens: 41_000 },
    { label: 'tools', tokens: 38_000 },
    { label: 'instructions', tokens: 29_000 },
  ],
};

// The Session's Context, then Usage valued by the 5-hour limit.
export const contextAndUsage = {
  context,
  usage: { limits, account },
} satisfies Pick<SheetProps, 'context' | 'usage'>;

// The 5-hour limit is nearly spent: the row's ring and value, and its meter on the page, turn red.
export const nearTheLimit = {
  context,
  usage: {
    limits: [
      {
        label: '5-hour limit',
        usedPercent: 92,
        resets: 'Resets in 38m',
        window: 'five_hour',
      },
      ...limits.filter((limit) => limit.window !== 'five_hour'),
    ],
    account,
  },
} satisfies Pick<SheetProps, 'context' | 'usage'>;
