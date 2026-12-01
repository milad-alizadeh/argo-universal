import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { wideBreakpoint } from '@repo/kit/mocks/story-layout';
import { expect, fireEvent, waitFor, within } from 'storybook/test';
import { configurationLabel } from '../../src/features/composer/components/composer-configuration/configuration-values';
import type { PlayContext } from './composer-story-context.test.mocks';
import {
  agentModelLabel,
  chooseModelLabel,
} from './composer-test-contract.test.mocks';

export type PickerStep = Pick<PlayContext, 'canvas' | 'userEvent'> & {
  width: number;
};

async function clickSettled(
  userEvent: PickerStep['userEvent'],
  target: HTMLElement,
): Promise<void> {
  await settleOverlays(target);
  await userEvent.click(target);
}

// Drives the Configure control the way a reader does, on a phone's sheet and on a desktop's popover alike.
export interface Configure {
  // Opens Configure; does nothing when it is already open.
  open(): Promise<void>;
  // A desktop's models stay open beside Configure after a pick; a phone's page slides back to Configure.
  chooseModel(name: string): Promise<void>;
  // `levels` are the names of the segments, in order.
  chooseEffort(levels: string[], name: string): Promise<void>;
  // The index of the selected segment.
  effort(): Promise<number>;
  // What the control's chip shows: the model on a phone, the effort level when wide.
  expectChip(model: string, effort?: string): Promise<void>;
}

export function configure(
  { canvas, userEvent }: Pick<PlayContext, 'canvas' | 'userEvent'>,
  width: number,
): Configure {
  const overlay = within(document.body);
  // Pairs with the `useOptionalSheet()` the composer reads: narrower than this it is a Sheet, otherwise a popover.
  const wide = width >= wideBreakpoint();

  // Radix marks a closing popover at once, before its exit transition ends.
  const modelsOpen = (): boolean =>
    overlay
      .queryByRole('dialog', { name: 'Model' })
      ?.getAttribute('data-state') === 'open';

  return {
    async open() {
      if (overlay.queryByRole('button', { name: chooseModelLabel })) return;
      await userEvent.click(
        await canvas.findByRole('button', { name: agentModelLabel }),
      );
      await overlay.findByRole('button', { name: chooseModelLabel });
    },
    async chooseModel(name) {
      if (!modelsOpen())
        await clickSettled(
          userEvent,
          await overlay.findByRole('button', { name: chooseModelLabel }),
        );

      const choice = await overlay.findByRole('radio', {
        name: configurationLabel(name),
      });

      await clickSettled(userEvent, choice);
      // A phone's next pick waits until the old choice has gone, or its click lands mid-slide.
      await (wide
        ? expect(choice).toHaveAttribute('aria-checked', 'true')
        : waitFor(() => expect(choice).not.toBeInTheDocument()));
    },
    async chooseEffort(levels, name) {
      const control = await findEffortControl();
      const target = levels.indexOf(name);

      if (target < 0) throw new Error(`Effort does not offer ${name}.`);

      for (const index of stepsBetween(effortIndex(control, levels), target))
        await pickEffort(control, levels, index);

      if (control.getAttribute('role') === 'group')
        within(control).getByRole('button', { name }).focus();
      else control.focus();
    },
    async effort() {
      const control = await findEffortControl();

      if (control instanceof HTMLInputElement) return Number(control.value);
      const all = within(control).queryAllByRole('button');

      if (all.length > 0)
        return all.findIndex(
          (segment) => segment.getAttribute('aria-pressed') === 'true',
        );
      throw new Error(
        'Use the current effort label when the control is a menu.',
      );
    },
    async expectChip(model, effort) {
      await expect(
        canvas.getByRole('button', { name: agentModelLabel, hidden: true }),
      ).toHaveTextContent(wide ? (effort ?? '') : model);
    },
  };
}

// The levels passed on the way from one to another, one at a time, as arrow keys would.
function stepsBetween(from: number, to: number): number[] {
  const direction = to > from ? 1 : -1;

  return Array.from(
    { length: Math.abs(to - from) },
    (_, step) => from + direction * (step + 1),
  );
}

export function queryEffortControl(): HTMLElement | null {
  const page = within(document.body);

  return (
    page.queryByRole('slider', { name: 'Effort' }) ??
    page.queryByRole('group', { name: 'Effort' }) ??
    page.queryByRole('button', { name: 'Effort' })
  );
}

export function findEffortControl(): Promise<HTMLElement> {
  return waitFor(() => {
    const control = queryEffortControl();

    if (!control) throw new Error('Effort control has not opened.');

    return control;
  });
}

function effortIndex(control: HTMLElement, levels: string[]): number {
  if (control instanceof HTMLInputElement) return Number(control.value);

  if (control.getAttribute('role') === 'group') {
    const selected = within(control).getByRole('button', { pressed: true });

    return levels.indexOf(selected.textContent ?? '');
  }

  const trigger = within(control);

  return levels.findIndex((label) => trigger.queryByText(label) !== null);
}

async function pickEffort(
  control: HTMLElement,
  levels: string[],
  index: number,
): Promise<void> {
  if (control instanceof HTMLInputElement) return setSlider(control, index);

  const name = levels[index] ?? '';

  if (control.getAttribute('role') === 'group') {
    const segment = within(control).getByRole('button', { name });
    await fireEvent.click(segment);
    await waitFor(() =>
      expect(segment).toHaveAttribute('aria-pressed', 'true'),
    );

    return;
  }

  await fireEvent.click(control);
  const choice = await within(document.body).findByRole('option', { name });
  await fireEvent.click(choice);
  await waitFor(() => expect(control).toHaveTextContent(name));
}

async function setSlider(
  input: HTMLInputElement,
  index: number,
): Promise<void> {
  Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )?.set?.call(input, String(index));
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await waitFor(() => expect(input).toHaveValue(String(index)));
}
