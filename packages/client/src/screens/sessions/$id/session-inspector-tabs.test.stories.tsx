import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { JSX } from 'react';
import { expect, fireEvent, waitFor, within } from 'storybook/test';
import { runningSubagent } from '../../../features/sessions/components/subagent-list/subagent-list.mocks';
import { OverflowingInspector } from './session-inspector.test.mocks';

const meta = {
  title: 'Tests/Screens/Sessions/Session/InspectorTabs',
  render: (): JSX.Element => <OverflowingInspector />,
  beforeEach: (): Promise<void> => settleLayout('wide'),
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const changesList = 'changes-files';

type Named = { name: string };

const fileHeader = (path: string): Named => ({ name: `Diff for ${path}` });

const firstFile = '/repo/src/module-1/index.ts';

const inspectorReady = { timeout: 10_000 };

// The compact sheet can briefly show before the wide tab, and the first header waits for its diff.
async function readyChanges(
  canvas: ReturnType<typeof within>,
): Promise<ReturnType<typeof within>> {
  const panel = await canvas.findByRole(
    'tabpanel',
    { name: 'Changes' },
    inspectorReady,
  );

  const changes = within(panel);

  await changes.findByRole('button', fileHeader(firstFile), inspectorReady);

  return changes;
}

// Hidden tab pages stay mounted, so the Changes list keeps its scroll and its folded files.
export const RemembersListPositionAcrossTabs: Story = {
  play: async ({ canvas, userEvent }) => {
    const changes = await readyChanges(canvas);
    const list = changes.getByTestId(changesList);

    list.scrollTop = 500;
    await fireEvent.scroll(list);
    await waitFor(() =>
      expect(list.scrollTop, 'initial scroll').toBeGreaterThan(400),
    );
    await userEvent.click(
      canvas.getByRole('tab', { name: /Background Tasks/ }),
    );
    await userEvent.click(canvas.getByRole('tab', { name: 'Changes' }));
    await waitFor(() =>
      expect(
        within(canvas.getByRole('tabpanel', { name: 'Changes' })).getByTestId(
          changesList,
        ).scrollTop,
        'restored scroll',
      ).toBeGreaterThan(400),
    );
  },
};

export const RemembersFoldedFilesAcrossTabs: Story = {
  play: async ({ canvas, userEvent }) => {
    const changes = await readyChanges(canvas);

    await userEvent.click(changes.getByRole('button', fileHeader(firstFile)));
    await expect(
      changes.getByRole('button', fileHeader(firstFile)),
    ).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(
      canvas.getByRole('tab', { name: /Background Tasks/ }),
    );
    await userEvent.click(canvas.getByRole('tab', { name: 'Changes' }));
    const returned = await readyChanges(canvas);

    await expect(
      returned.getByRole('button', fileHeader(firstFile)),
    ).toHaveAttribute('aria-expanded', 'false');
  },
};

const backgroundTasks = 'Background Tasks';

const backToShells = 'Back to Background Tasks';

async function readyShellDetail(
  canvas: ReturnType<typeof within>,
): Promise<ReturnType<typeof within>> {
  const panel = await canvas.findByRole(
    'tabpanel',
    { name: backgroundTasks },
    inspectorReady,
  );

  const shells = within(panel);

  await expect(
    await shells.findByRole('button', { name: backToShells }, inspectorReady),
  ).toBeVisible();

  return shells;
}

export const RemembersShellDetailAcrossTabs: Story = {
  play: async ({ canvas, userEvent }) => {
    const shellTab = { name: new RegExp(backgroundTasks) };

    await userEvent.click(await canvas.findByRole('tab', shellTab));
    await userEvent.click(
      await canvas.findByRole('button', { name: /^pnpm dev,/ }),
    );
    await readyShellDetail(canvas);
    await userEvent.click(canvas.getByRole('tab', { name: 'Changes' }));
    await readyChanges(canvas);
    await userEvent.click(canvas.getByRole('tab', shellTab));

    const restored = await readyShellDetail(canvas);

    await expect(restored.getByTestId('shell-output')).toBeVisible();
  },
};

const backToAgents = 'Back to Agents';

export const RemembersAgentDetailAcrossTabs: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('tab', { name: /Agents/ }));
    await userEvent.click(
      await canvas.findByRole('button', {
        name: new RegExp(`^${runningSubagent.title},`),
      }),
    );
    await expect(
      canvas.getByRole('button', { name: backToAgents }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole('tab', { name: 'Changes' }));
    await userEvent.click(canvas.getByRole('tab', { name: /Agents/ }));
    /*
     * The open Feed stays mounted while the page is hidden. A busy runner
     * can take more than a second to show it again.
     */
    await expect(
      await canvas.findByRole('button', { name: backToAgents }, inspectorReady),
    ).toBeVisible();
    await expect(
      canvas.getAllByText(/^Use apply_patch to change beta to gamma/)[0],
    ).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: backToAgents }));
    await expect(
      canvas.getByRole('button', {
        name: new RegExp(`^${runningSubagent.title},`),
      }),
    ).toBeVisible();
  },
};

/*
 * toBeVisible walks the ancestors, so it passes for a page that paints through its hidden tab; this asks the page
 * itself. A pressable's transition holds it visible for its duration, so the stories wait for it to go.
 */
const paints = (element: HTMLElement): boolean =>
  element.checkVisibility({ visibilityProperty: true });

export const HidesOpenAgentFeedBehindAnotherTab: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('tab', { name: /Agents/ }));
    await userEvent.click(
      await canvas.findByRole('button', {
        name: new RegExp(`^${runningSubagent.title},`),
      }),
    );

    const back = canvas.getByRole('button', { name: backToAgents });

    await expect(paints(back)).toBe(true);
    await userEvent.click(canvas.getByRole('tab', { name: 'Changes' }));
    await waitFor(() => expect(paints(back)).toBe(false));
  },
};

export const HidesOpenShellBehindAnotherTab: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('tab', { name: /Background Tasks/ }),
    );
    await userEvent.click(
      await canvas.findByRole('button', { name: /^pnpm dev,/ }),
    );

    const output = canvas.getByTestId('shell-output');

    await expect(paints(output)).toBe(true);
    await userEvent.click(canvas.getByRole('tab', { name: 'Changes' }));
    await waitFor(() => expect(paints(output)).toBe(false));
  },
};

export const HidesAgentsListBehindAnotherTab: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('tab', { name: /Agents/ }));

    const row = await canvas.findByRole('button', {
      name: new RegExp(`^${runningSubagent.title},`),
    });

    await expect(paints(row)).toBe(true);
    await userEvent.click(canvas.getByRole('tab', { name: 'Changes' }));
    await waitFor(() => expect(paints(row)).toBe(false));
  },
};

export const KeepsComparisonAboveScrollingFiles: Story = {
  play: async ({ canvas }) => {
    const page = await readyChanges(canvas);

    const comparison = page.getByRole('button', {
      name: /^Comparison/,
    });

    const files = page.getByTestId(changesList);

    const top = comparison.getBoundingClientRect().top;

    files.scrollTop = 500;
    await fireEvent.scroll(files);
    await waitFor(() => expect(files.scrollTop).toBeGreaterThan(400));
    await expect(comparison).toBeVisible();
    await expect(comparison.getBoundingClientRect().top).toBe(top);
    await expect(comparison.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      files.getBoundingClientRect().top,
    );
  },
};
