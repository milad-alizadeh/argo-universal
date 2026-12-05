import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, waitFor } from 'storybook/test';
import { page } from 'vitest/browser';
import sidebars, { SessionsOnTwoServers } from './sidebars.stories';

const meta = {
  ...sidebars,
  title: 'Tests/Frame/Sidebars',
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const ownName = /^This computer/;

const pairedName = /^Paired MacBook Pro/;

const selectedAttribute = 'aria-selected';

const sidebarLayout = (): Promise<void> => settleLayout(1420, 940);

export const ScrollsTheSelectedServerTabIntoView: Story = {
  ...SessionsOnTwoServers,
  play: async ({ canvas }) => {
    await sidebarLayout();
    const own = await canvas.findByRole('tab', { name: ownName });
    const paired = canvas.getByRole('tab', { name: pairedName });
    const strip = canvas.getByRole('tablist');

    await expect(own).toHaveAttribute(selectedAttribute, 'true');
    await expect(strip.scrollWidth).toBeGreaterThan(strip.clientWidth);

    await page.getByRole('tab', { name: pairedName }).click();
    await waitFor(async () => {
      await expect(paired).toHaveAttribute(selectedAttribute, 'true');
      await expect(strip.scrollLeft).toBeGreaterThan(0);
      await expect(paired.getBoundingClientRect().right).toBeLessThanOrEqual(
        strip.getBoundingClientRect().right + 1,
      );
    });

    await page.getByRole('tab', { name: ownName }).click();
    await waitFor(async () => {
      await expect(own).toHaveAttribute(selectedAttribute, 'true');
      await expect(strip.scrollLeft).toBe(0);
    });
  },
};

export const KeepsInactiveServerPageOutsideThePane: Story = {
  ...SessionsOnTwoServers,
  play: async ({ canvas, canvasElement }) => {
    await sidebarLayout();
    const own = await canvas.findByRole('tab', { name: ownName });
    const paired = canvas.getByRole('tab', { name: pairedName });
    const pane = (await canvas.findByRole('tabpanel')).getBoundingClientRect();
    await page.getByRole('tab', { name: pairedName }).click();
    await waitFor(async () => {
      await expect(paired).toHaveAttribute(selectedAttribute, 'true');
      await expect(
        canvas.getByRole('tabpanel').getBoundingClientRect().left,
      ).toBeCloseTo(pane.left, 0);
    });

    // Read the page bounds as the pager updates its position during the switch.
    const panels = canvas.getAllByRole('tabpanel', { hidden: true });
    await expect(panels).toHaveLength(2);

    let inactiveOverlap = 0;

    const sample = (): void => {
      const selectedPanel = canvas.getByRole('tabpanel');

      for (const inactivePanel of panels.filter(
        (panel) => panel !== selectedPanel,
      )) {
        const bounds = inactivePanel.getBoundingClientRect();
        inactiveOverlap = Math.max(
          inactiveOverlap,
          Math.min(bounds.right, pane.right) - Math.max(bounds.left, pane.left),
        );
      }
    };

    sample();

    const observer = new MutationObserver(sample);
    observer.observe(canvasElement, {
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'aria-hidden'],
    });

    try {
      await page.getByRole('tab', { name: ownName }).click();
      await waitFor(async () => {
        await expect(own).toHaveAttribute(selectedAttribute, 'true');
        await expect(
          canvas.getByRole('tabpanel').getBoundingClientRect().left,
        ).toBeCloseTo(pane.left, 0);
      });
      sample();
    } finally {
      observer.disconnect();
    }

    await expect(inactiveOverlap).toBeLessThanOrEqual(1);
  },
};
