import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { screen, within } from 'storybook/test';
import type { Story } from '../../../../mocks/session-view/session-view-story.test.mocks';

type WorkbenchInteraction = Pick<
  Parameters<NonNullable<Story['play']>>[0],
  'canvas' | 'userEvent'
>;

async function openSessionMenu({
  canvas,
  userEvent,
}: WorkbenchInteraction): Promise<ReturnType<typeof within>> {
  await userEvent.click(await canvas.findByRole('button', { name: 'More' }));

  return within(await screen.findByRole('menu'));
}

export async function openWorkbench(
  interaction: WorkbenchInteraction,
): Promise<ReturnType<typeof within>> {
  const menu = await openSessionMenu(interaction);
  const workbench = menu.getByRole('menuitem', { name: 'Workbench' });

  await settleOverlays(workbench);
  await interaction.userEvent.click(workbench);

  const sheet = await screen.findByRole('dialog', { name: 'Workbench' });

  await settleOverlays(sheet);

  return within(sheet);
}
