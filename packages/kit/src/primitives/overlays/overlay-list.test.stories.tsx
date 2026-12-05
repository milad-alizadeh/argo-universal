import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, waitFor, within } from 'storybook/test';
import { userEvent as browserUser } from 'vitest/browser';
import { settleOverlays } from '#mocks/settle-overlays';
import { settleLayout } from '#mocks/story-layout';
import { OverlayListPreview } from './overlay-list.mocks';

const meta = {
  title: 'Tests/Design System/Primitives/Overlays/List',
  component: OverlayListPreview,
  beforeEach: (): Promise<void> => settleLayout('wide'),
} satisfies Meta<typeof OverlayListPreview>;

export default meta;

type Story = StoryObj<typeof meta>;

interface OpeningAnimation {
  animation: Promise<Animation>;
  stop: () => void;
}

function watchEntrance(): OpeningAnimation {
  const next = Promise.withResolvers<Animation>();
  const controller = new AbortController();

  document.addEventListener(
    'animationstart',
    (event) => {
      const { target, animationName } = event;

      if (
        !(target instanceof HTMLElement) ||
        !target.closest('[role="menu"], [role="dialog"]')
      )
        return;

      if (animationName !== 'enter' && animationName !== 'popover-in') return;

      const entrance = target
        .getAnimations()
        .find(
          (animation) =>
            animation instanceof CSSAnimation &&
            animation.animationName === animationName,
        );

      if (!entrance) return;
      entrance.pause();
      entrance.currentTime = 0;
      next.resolve(entrance);
      controller.abort();
    },
    { capture: true, signal: controller.signal },
  );

  return { animation: next.promise, stop: (): void => controller.abort() };
}

async function sizesDuringEntrance(
  row: HTMLElement,
  animation: Animation,
): Promise<void> {
  const endTime = animation.effect?.getComputedTiming().endTime;

  if (typeof endTime !== 'number')
    throw new Error('The overlay did not animate');

  try {
    const start = row.getBoundingClientRect();

    animation.currentTime = endTime - 0.1;

    const end = row.getBoundingClientRect();

    await expect(start.width).toBeCloseTo(end.width, 1);
    await expect(start.height).toBeCloseTo(end.height, 1);
    await expect(start.top).not.toBeCloseTo(end.top, 1);
  } finally {
    animation.play();
  }
}

function scrollParent(row: HTMLElement, panel: HTMLElement): HTMLElement {
  let parent = row.parentElement;

  while (parent && panel.contains(parent)) {
    const { overflowY } = getComputedStyle(parent);

    if (overflowY === 'auto' && parent.scrollHeight > parent.clientHeight)
      return parent;
    parent = parent.parentElement;
  }

  throw new Error('The long List has no scroll surface');
}

async function scrollsThroughRows(
  panel: HTMLElement,
  row: HTMLElement,
): Promise<void> {
  const content = within(panel);
  const scroll = scrollParent(row, panel);
  const role = panel.matches('[role="menu"]') ? 'menuitem' : 'button';

  const header =
    role === 'button' ? content.getByRole('heading', { name: 'Row 1' }) : null;

  await browserUser.wheel(scroll, { direction: 'down', times: 2 });
  await waitFor(() => expect(scroll.scrollTop).toBeGreaterThan(0));

  if (header)
    await waitFor(() =>
      expect(header.getBoundingClientRect().top).toBeCloseTo(
        scroll.getBoundingClientRect().top,
        0,
      ),
    );

  await browserUser.wheel(scroll, { direction: 'down', times: 40 });

  const last = await content.findByRole(role, { name: 'Row 36' });

  await waitFor(() =>
    expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      scroll.getBoundingClientRect().bottom + 1,
    ),
  );
}

function stableOverlay({
  overlay,
  long,
}: Parameters<typeof OverlayListPreview>[0]): Story {
  return {
    args: { overlay, long },
    play: async ({ canvas, userEvent }) => {
      const entrance = watchEntrance();
      const page = within(document.body);
      const trigger = canvas.getByRole('button', { name: 'Open rows' });

      try {
        trigger.focus();
        await userEvent.keyboard('{Enter}');

        const animation = await entrance.animation;

        const panel = await page.findByRole(
          overlay === 'menu' ? 'menu' : 'dialog',
        );

        const name = long ? 'Row 2' : 'Second row';
        const kind = overlay === 'menu' ? 'menuitem' : 'button';

        const row = await within(panel).findByRole(kind, { name });

        await sizesDuringEntrance(row, animation);
        await settleOverlays(row);
        await waitFor(() =>
          expect(panel.contains(document.activeElement)).toBe(true),
        );

        if (long) await scrollsThroughRows(panel, row);
        else {
          const last = within(panel).getByRole(kind, { name: 'Third row' });

          await expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(
            panel.getBoundingClientRect().bottom,
          );
        }

        await userEvent.keyboard('{Escape}');
        await waitFor(() => expect(trigger).toHaveFocus());
      } finally {
        entrance.stop();
      }
    },
  };
}

export const ShortMenu = stableOverlay({ overlay: 'menu' });

export const LongMenu = stableOverlay({ overlay: 'menu', long: true });

export const ShortPopover = stableOverlay({ overlay: 'popover' });

export const LongPopover = stableOverlay({ overlay: 'popover', long: true });

export const ShortDialog = stableOverlay({ overlay: 'dialog' });

export const LongDialog = stableOverlay({ overlay: 'dialog', long: true });
