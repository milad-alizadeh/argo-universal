import { type AgentServer } from '@repo/contracts';
import { settleLayout, wideBreakpoint } from '@repo/kit/mocks/story-layout';
import { recordedSessionOptions } from '@repo/mocks/app';
import { fn, expect, within } from 'storybook/test';
import { composerTodos } from '../composer-mock';
import { type Story } from './composer-story-context.test.mocks';
import {
  subagentCountLabel,
  newCheckoutLabel,
} from './composer-test-contract.test.mocks';
import { firstAgent } from './recorded-catalog.test.mocks';

export function phoneStatusControls(agent: AgentServer): Story {
  return {
    args: {
      configuration: {
        agent,
        configOptions: recordedSessionOptions(agent.id),
        onConfigChange: fn(),
        checkout: {
          branch: 'main',
          newWorktree: true,
          onNewWorktreeChange: fn(),
        },
      },
      status: {
        plan: composerTodos,
        subagents: { count: 2, running: true, onPress: fn() },
        shells: { count: 1, running: false, onPress: fn() },
      },
    },
    play: async ({ canvas }) => {
      await settleLayout('phone');
      await expect(
        canvas.queryByRole('button', { name: 'Checkout' }),
      ).not.toBeInTheDocument();
      await expect(canvas.getByRole('button', { name: 'Todos' })).toBeVisible();
      // Subagents and Background Tasks live in the Workbench, so the phone's tray has no pill for them.
      await expect(
        canvas.queryByRole('button', { name: subagentCountLabel }),
      ).not.toBeInTheDocument();
      await expect(
        canvas.queryByRole('button', { name: 'Background Tasks: 1' }),
      ).not.toBeInTheDocument();
    },
  };
}

export function createdCheckoutIsReadOnly(width: number): Story {
  return {
    args: {
      configuration: {
        agent: firstAgent,
        configOptions: recordedSessionOptions(firstAgent.id),
        onConfigChange: fn(),
        checkout: {
          branch: 'main',
          newWorktree: true,
          path: '/Developer/project/.worktrees/created-worktree',
          onNewWorktreeChange: fn(),
        },
      },
    },
    play: async ({ canvas, userEvent, args }) => {
      const overlay = within(document.body);
      await settleLayout(width);

      if (width < wideBreakpoint()) {
        await expect(
          canvas.queryByText('created-worktree', { exact: true }),
        ).not.toBeInTheDocument();
      } else {
        const name = canvas.getByText('created-worktree', { exact: true });
        await expect(name).toBeVisible();
        await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
        await userEvent.click(name);
      }

      await expect(
        canvas.queryByRole('button', { name: 'Checkout' }),
      ).not.toBeInTheDocument();
      await expect(
        overlay.queryByRole('textbox', { name: 'Search branches' }),
      ).not.toBeInTheDocument();
      await expect(
        overlay.queryByRole('switch', { name: newCheckoutLabel }),
      ).not.toBeInTheDocument();
      await expect(
        args.configuration?.checkout.onNewWorktreeChange,
      ).not.toHaveBeenCalled();
    },
  };
}
