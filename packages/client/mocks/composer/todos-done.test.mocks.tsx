import { settleLayout } from '@repo/kit/mocks/story-layout';
import { waitFor, expect, within } from 'storybook/test';
import { Composer } from '../../src/features/composer/components/composer/composer';
import { composerProps, composerTodosDone } from '../composer-mock';
import { type Story } from './composer-story-context.test.mocks';
import { planTitle } from './composer-test-contract.test.mocks';

export function todosDone(width: number): Story {
  return {
    render: (args) => (
      <Composer
        {...composerProps({
          ...args,
          sessionStarted: true,
          plan: composerTodosDone,
        })}
      />
    ),
    play: async ({ canvas, userEvent }) => {
      const overlay = within(document.body);
      await settleLayout(width);
      const plan = canvas.getByRole('button', { name: 'Todos' });
      await expect(plan).toBeVisible();

      // Every width shows the tray's row, its icon and count with no "Todos" word, and opens the steps under it.
      await expect(plan).toHaveTextContent('3/3');
      await expect(plan).not.toHaveTextContent('Todos');
      await userEvent.click(plan);
      await waitFor(() => expect(canvas.getByText(planTitle)).toBeVisible());
      await expect(overlay.queryByRole('dialog')).not.toBeInTheDocument();

      await expect(
        overlay.queryByRole('progressbar', { name: /in progress$/ }),
      ).not.toBeInTheDocument();
    },
  };
}
