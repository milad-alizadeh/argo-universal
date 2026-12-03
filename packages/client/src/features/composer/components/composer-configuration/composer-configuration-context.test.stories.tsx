import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, fn, waitFor, within } from 'storybook/test';
import { ComposerAgentModelControl } from './composer-configuration';
import {
  ContextInUse,
  ContextNearlyFull,
  fastModeConfiguration,
  NewSessionSheet,
  EffortMenu,
  WiderEffortLabels,
} from './composer-configuration-fixtures';
import { DefaultEffort } from './composer-configuration.stories';

const compact = fn();

const clear = fn();

const sheetName = 'Agent and model';

const ringName = 'Context window';

const meta = {
  title: 'Tests/Composer/ComposerConfiguration/Context',
  component: ComposerAgentModelControl,
  render: DefaultEffort.render,
  args: NewSessionSheet,
  beforeEach: (): void => {
    compact.mockClear();
    clear.mockClear();
  },
} satisfies Meta<typeof ComposerAgentModelControl>;

export default meta;

type Story = StoryObj<typeof meta>;

type Play = NonNullable<Story['play']>;

type Step = Parameters<Play>[0];

async function openSheet(
  { canvas, userEvent }: Step,
  trigger: typeof sheetName | typeof ringName,
): Promise<ReturnType<typeof within>> {
  await userEvent.click(canvas.getByRole('button', { name: trigger }));

  const dialog = await within(document.body).findByRole('dialog', {
    name: sheetName,
  });

  await settleOverlays(dialog);

  return within(dialog);
}

export const BothEntrancesOpenTheSameSheet: Story = {
  args: {
    context: { ...ContextInUse.context, onCompact: compact, onClear: clear },
  },
  play: async (step) => {
    await settleLayout(layoutWidths.phone);
    const sheet = await openSheet(step, ringName);
    await waitFor(() =>
      expect(sheet.getByText(/52k conversation/)).toBeVisible(),
    );

    const compactButton = sheet.getByRole('button', { name: 'Compact' });
    const clearButton = sheet.getByRole('button', { name: 'Clear' });
    await settleOverlays(compactButton);
    await expect(
      compactButton.getBoundingClientRect().right,
    ).toBeLessThanOrEqual(clearButton.getBoundingClientRect().left);
    await step.userEvent.click(compactButton);
    await expect(compact).toHaveBeenCalledOnce();
    await expect(clear).not.toHaveBeenCalled();

    const root = within(document.body);
    await waitFor(() =>
      expect(root.queryByRole('dialog', { name: sheetName })).toBeNull(),
    );
    const reopened = await openSheet(step, sheetName);
    await expect(
      await reopened.findByRole('progressbar', { name: 'Context used' }),
    ).toHaveAttribute('aria-valuenow', '38');

    const clearAction = reopened.getByRole('button', { name: 'Clear' });
    await settleOverlays(clearAction);
    await step.userEvent.click(clearAction);
    await expect(clear).toHaveBeenCalledOnce();
    await expect(compact).toHaveBeenCalledOnce();
  },
};

export const WarningReplacesBreakdown: Story = {
  args: ContextNearlyFull,
  play: async (step) => {
    await settleLayout(layoutWidths.phone);
    const sheet = await openSheet(step, ringName);
    await expect(await sheet.findByText(/Nearly full/)).toBeVisible();
    await expect(sheet.queryByText(/conversation/)).not.toBeInTheDocument();
  },
};

export const NewSessionHidesContext: Story = {
  args: NewSessionSheet,
  play: async (step) => {
    await settleLayout(layoutWidths.phone);
    const sheet = await openSheet(step, ringName);
    await expect(
      await sheet.findByRole('button', { name: /^Agent,/ }),
    ).toBeVisible();
    await expect(sheet.queryByRole('progressbar')).not.toBeInTheDocument();
    await expect(
      sheet.queryByRole('button', { name: 'Compact' }),
    ).not.toBeInTheDocument();
  },
};

export const LongLabelsFitWithoutTruncation: Story = {
  args: WiderEffortLabels,
  play: async (step) => {
    await settleLayout(420);
    const sheet = await openSheet(step, sheetName);
    const group = await sheet.findByRole('group', { name: 'Effort' });
    const right = group.getBoundingClientRect().right;

    for (const item of within(group).getAllByRole('button')) {
      await expect(item.getBoundingClientRect().right).toBeLessThanOrEqual(
        right,
      );
      const label = within(item).getByText(item.textContent ?? '');
      await expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
    }
  },
};

function effortFallsBackToMenu(width: number): Story {
  return {
    args: EffortMenu,
    play: async (step) => {
      await settleLayout(width);
      const overlay = await openSheet(step, sheetName);
      const effort = await overlay.findByRole('button', { name: 'Effort' });
      await settleOverlays(effort);
      await step.userEvent.click(effort);

      const choice = await within(document.body).findByRole('option', {
        name: /Extended reasoning/,
      });

      choice.scrollIntoView({ block: 'nearest' });
      await settleOverlays(choice);
      await step.userEvent.click(choice);
      await waitFor(() =>
        expect(effort).toHaveTextContent('Extended reasoning'),
      );
      await expect(
        overlay.queryByRole('group', { name: 'Effort' }),
      ).not.toBeInTheDocument();
    },
  };
}

export const EffortFallsBackToMenu = effortFallsBackToMenu(375);

export const WideEffortFallsBackToMenu = effortFallsBackToMenu(
  layoutWidths.wide,
);

export const WideEffortFitsAsSegments: Story = {
  args: fastModeConfiguration,
  play: async (step) => {
    await settleLayout(layoutWidths.wide);
    const overlay = await openSheet(step, sheetName);
    const effort = await overlay.findByRole('group', { name: 'Effort' });
    const medium = within(effort).getByRole('button', { name: 'Medium' });
    const low = within(effort).getByRole('button', { name: 'Low' });

    await expect(medium).toHaveAttribute('aria-pressed', 'true');
    await step.userEvent.click(low);
    await expect(low).toHaveAttribute('aria-pressed', 'true');
    await expect(overlay.queryByRole('slider')).not.toBeInTheDocument();
  },
};

export const RingRegainsFocusAfterEscape: Story = {
  args: ContextInUse,
  play: async (step) => {
    await settleLayout(layoutWidths.phone);
    const ring = step.canvas.getByRole('button', { name: ringName });
    await openSheet(step, ringName);
    await step.userEvent.keyboard('{Escape}');
    await waitFor(() => expect(ring).toHaveFocus());
  },
};
