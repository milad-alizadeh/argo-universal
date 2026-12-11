import type { ContextUsage } from '@repo/contracts';
import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { expect, fn, screen, within, waitFor } from 'storybook/test';
import { composerStatus } from '#features/sessions';
import { SessionDetailView } from './session-detail-view';
import {
  usageAccountSession,
  usageLimitsSession,
} from './session-detail-view-usage.mocks';
import { idleSession } from './session-detail-view.mocks';

const meta = {
  title: 'Tests/Screens/Sessions/Session/Usage',
  parameters: { screenPreview: true },
  render: (): React.JSX.Element => (
    <SessionDetailView state="open" {...idleSession} />
  ),
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const contextLabel = 'Context window';

const renderUsage = (usage?: ContextUsage) => (): React.JSX.Element => (
  <SessionDetailView
    state="open"
    {...idleSession}
    composer={{
      ...idleSession.composer,
      status: composerStatus(null, usage),
    }}
  />
);

interface ContextLevel {
  usage: ContextUsage;
  used: string;
  size: string;
  percent: number;
  description?: RegExp;
  zone: 'Smart zone' | 'Dumb zone';
}

const low: ContextLevel = {
  usage: { used: 34_000, size: 200_000 },
  used: '34k',
  size: '200k',
  percent: 17,
  zone: 'Smart zone',
};

const high: ContextLevel = {
  usage: { used: 170_000, size: 200_000 },
  used: '170k',
  size: '200k',
  percent: 85,
  zone: 'Dumb zone',
};

const full: ContextLevel = {
  usage: { used: 200_000, size: 200_000 },
  used: '200k',
  size: '200k',
  percent: 100,
  zone: 'Dumb zone',
};

const contextRing = (
  width: number,
  level: ContextLevel,
  inlineTokens: boolean,
): Story => ({
  render: renderUsage(level.usage),
  play: async ({ canvas, userEvent }) => {
    await settleLayout(width);
    const trigger = canvas.getByRole('button', { name: contextLabel });
    const summary = `${level.used} / ${level.size}`;
    await (inlineTokens
      ? expect(trigger).toHaveTextContent(summary)
      : expect(trigger).not.toHaveTextContent(level.used));

    await userEvent.click(trigger);
    const panel = within(await within(document.body).findByRole('dialog'));
    await waitFor(() =>
      expect(panel.getByText(`/ ${level.size} tokens`)).toBeVisible(),
    );
    await expect(panel.getByText(level.used)).toBeVisible();

    if (level.description)
      await expect(panel.getByText(level.description)).toBeVisible();

    await expect(
      panel.getByText(`${level.percent}% · ${level.zone}`),
    ).toBeVisible();
    await expect(panel.getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      String(level.percent),
    );
    await expect(panel.queryByText('Turn usage')).not.toBeInTheDocument();
    await expect(panel.queryByText('Thought')).not.toBeInTheDocument();
  },
});

export const LowDesktop = contextRing(layoutWidths.wide, low, true);

export const LowPhone: Story = {
  render: renderUsage({ ...low.usage, scope: 'model-call' }),
  play: async ({ canvas, userEvent }) => {
    await settleLayout(layoutWidths.phone);
    const trigger = canvas.getByRole('button', { name: contextLabel });
    await expect(trigger).not.toHaveTextContent(low.used);
    await userEvent.click(trigger);

    const panel = within(
      await within(document.body).findByRole('dialog', {
        name: 'Agent and model',
      }),
    );

    await waitFor(() =>
      expect(panel.getByLabelText(/estimate.*last model call/i)).toBeVisible(),
    );
    await expect(panel.getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      String(low.percent),
    );
    await expect(panel.queryByText(/smart zone/i)).not.toBeInTheDocument();
  },
};

export const High = contextRing(layoutWidths.wide, high, true);

export const Full = contextRing(layoutWidths.wide, full, true);

const lastCall: ContextLevel = {
  ...low,
  used: '~34k',
  description: /last model call/i,
  usage: { ...low.usage, scope: 'model-call' },
};

export const Partial = contextRing(layoutWidths.wide, lastCall, true);

export const Missing: Story = {
  render: renderUsage(),
  play: async ({ canvas }) => {
    await settleLayout(layoutWidths.wide);
    await expect(
      canvas.queryByRole('button', { name: contextLabel }),
    ).not.toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Send' })).toBeVisible();
  },
};

const usageLabel = 'Usage';

// The fixture's account, with this story's own Manage.
function withManage(
  session: typeof usageAccountSession,
  onManage: () => void,
  onSignInWithAnotherAccount?: () => void,
): typeof usageAccountSession {
  const { status } = session.composer;
  const usage = status?.usage;

  const account = usage?.account && {
    ...usage.account,
    onManage,
    ...(onSignInWithAnotherAccount && { onSignInWithAnotherAccount }),
  };

  return {
    ...session,
    composer: {
      ...session.composer,
      status: usage && { ...status, usage: { ...usage, account } },
    },
  };
}

const renderUsageLimits = (): React.JSX.Element => (
  <SessionDetailView state="open" {...usageLimitsSession} />
);

// The Usage control draws the Server's Usage limits, shortest window first, each with its reset still ahead.
export const UsageLimitsDesktop: Story = {
  render: renderUsageLimits,
  play: async ({ canvas, userEvent }) => {
    await settleLayout(layoutWidths.wide);
    const trigger = canvas.getByRole('button', { name: usageLabel });
    await expect(trigger).toHaveTextContent('54%');

    await userEvent.click(trigger);
    const panel = within(await within(document.body).findByRole('dialog'));
    await waitFor(() => expect(panel.getByText('5-hour limit')).toBeVisible());
    await expect(panel.getByText('Resets in 2h 14m')).toBeVisible();
    await expect(panel.getByText('Weekly limit')).toBeVisible();
    await expect(panel.getByText('31%')).toBeVisible();
    await expect(panel.getByText('Resets in 3d 4h')).toBeVisible();
    await expect(panel.getByText('Monthly extra usage')).toBeVisible();
    await expect(panel.getAllByText(/^Resets in /)).toHaveLength(2);
  },
};

const manage = fn();

const signInWithAnotherAccount = fn();

type Play = Parameters<NonNullable<Story['play']>>[0];

const openManage = async ({
  canvas,
  userEvent,
}: Pick<Play, 'canvas' | 'userEvent'>): Promise<ReturnType<typeof within>> => {
  await userEvent.click(canvas.getByRole('button', { name: usageLabel }));
  const panel = within(await within(document.body).findByRole('dialog'));
  await waitFor(() => expect(panel.getByText('you@work.com')).toBeVisible());
  await settleOverlays();
  await userEvent.click(panel.getByRole('button', { name: 'Manage' }));
  const menu = within(await screen.findByRole('menu'));

  await settleOverlays(menu.getByRole('menuitem', { name: 'Account' }));

  return menu;
};

// The account and its plan sit under the heading, and Account closes the detail before it leaves.
export const UsageAccountIsNamedAndManaged: Story = {
  render: () => (
    <SessionDetailView
      state="open"
      {...withManage(usageAccountSession, manage)}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    await settleLayout(layoutWidths.wide);
    const menu = await openManage({ canvas, userEvent });
    await expect(menu.getByRole('menuitem', { name: 'Account' })).toBeVisible();
    await expect(
      menu.queryByRole('menuitem', { name: 'Sign in with another account' }),
    ).toBeNull();
    await userEvent.click(menu.getByRole('menuitem', { name: 'Account' }));
    await waitFor(() => expect(manage).toHaveBeenCalled());
  },
};

// Signing in with another account closes the detail, then leaves for the account page once it has switched.
export const UsageManageSignsInWithAnotherAccount: Story = {
  render: () => (
    <SessionDetailView
      state="open"
      {...withManage(usageAccountSession, manage, signInWithAnotherAccount)}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    await settleLayout(layoutWidths.wide);
    const menu = await openManage({ canvas, userEvent });

    const signIn = menu.getByRole('menuitem', {
      name: 'Sign in with another account',
    });

    await settleOverlays(signIn);
    await userEvent.click(signIn);
    await waitFor(() => expect(signInWithAnotherAccount).toHaveBeenCalled());
  },
};

// A phone's Composer row keeps no room for Usage (owner, 2026-10-21).
export const UsageLimitsPhone: Story = {
  render: renderUsageLimits,
  play: async ({ canvas }) => {
    await settleLayout(layoutWidths.phone);
    await expect(
      canvas.queryByRole('button', { name: usageLabel }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole('button', { name: contextLabel }),
    ).toBeVisible();
  },
};
