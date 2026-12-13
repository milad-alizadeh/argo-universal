import { wideBreakpoint } from '@repo/kit/mocks/story-layout';
import { expect, within, waitFor } from 'storybook/test';
import type { PlayContext } from './composer-story-context.test.mocks';
import {
  planTitle,
  expandedAttribute,
} from './composer-test-contract.test.mocks';

type SessionStep = Pick<PlayContext, 'canvas'> & { width: number };

export async function expectSessionPath({
  canvas,
  width,
}: SessionStep): Promise<void> {
  await (width < wideBreakpoint()
    ? expect(
        canvas.queryByText('session', { exact: true }),
      ).not.toBeInTheDocument()
    : expect(canvas.getByText('session', { exact: true })).toBeVisible());
}

export async function expectOpenedTodos({
  canvas,
}: Pick<PlayContext, 'canvas'>): Promise<void> {
  const overlay = within(document.body);

  // Every width opens the steps in the tray, under the row, as a wide window does.
  await expect(overlay.queryByRole('dialog')).not.toBeInTheDocument();
  await waitFor(() => expect(canvas.getByText(planTitle)).toBeVisible());
  await expect(canvas.getByRole('button', { name: 'Todos' })).toHaveAttribute(
    expandedAttribute,
    'true',
  );
}

export async function closeRunningTodos({
  canvas,
  userEvent,
}: Pick<PlayContext, 'canvas' | 'userEvent'>): Promise<void> {
  await userEvent.click(canvas.getByRole('button', { name: 'Todos' }));
  await waitFor(() => expect(canvas.queryByText(planTitle)).not.toBeVisible());
}
