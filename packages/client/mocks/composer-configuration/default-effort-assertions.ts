import { layoutWidths } from '@repo/kit/mocks/story-layout';
import { expect, waitFor, within } from 'storybook/test';
import { type Configuration } from './common';
import type { DefaultEffortCase } from './default-effort-cases';

export interface DefaultEffortScenario {
  width: number;
  recorded: DefaultEffortCase;
}

export async function assertDefaultEffort(
  segmented: HTMLElement,
  recorded: DefaultEffortCase,
  onConfigChange: Configuration['onConfigChange'],
): Promise<void> {
  const overlay = within(document.body);
  await expect(
    overlay.queryByText('No selection', { exact: true }),
  ).not.toBeInTheDocument();
  await expect(
    overlay.queryByRole('switch', { name: 'Fast mode' }),
  ).not.toBeInTheDocument();

  if (segmented instanceof HTMLInputElement)
    await expect(segmented).toHaveAttribute(
      'aria-valuetext',
      recorded.selected.name,
    );
  else if (segmented.getAttribute('role') === 'group')
    await expect(
      within(segmented).getByRole('button', { pressed: true }),
    ).toHaveTextContent(recorded.selected.name);
  else await expect(segmented).toHaveTextContent(recorded.selected.name);
  await assertDefaultEffortCommit(onConfigChange, recorded);
}

async function assertDefaultEffortCommit(
  onConfigChange: Configuration['onConfigChange'],
  recorded: DefaultEffortCase,
): Promise<void> {
  await waitFor(() =>
    expect(onConfigChange).toHaveBeenCalledWith(
      recorded.configId,
      recorded.selected.value,
    ),
  );
}

export async function assertCommittedDefaultEffort(
  controls: { trigger: HTMLElement; segmented: HTMLElement },
  { recorded, width }: DefaultEffortScenario,
): Promise<void> {
  if (width === layoutWidths.wide)
    await expect(controls.trigger).toHaveTextContent(recorded.selected.name);
}
