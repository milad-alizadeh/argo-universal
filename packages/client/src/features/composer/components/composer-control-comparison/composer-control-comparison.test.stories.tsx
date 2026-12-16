import { nativeGlassFixture } from '@repo/kit/mocks/native-glass';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import { LiquidGlassPlatform } from '@repo/kit/primitives/content/liquid-glass';
import type { Decorator, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { expect, fn, waitFor, within } from 'storybook/test';
import { sharedControls } from './composer-control-comparison-fixtures';
import comparisonMeta, {
  SharedControls,
} from './composer-control-comparison.stories';

const native = nativeGlassFixture();

const withNativeGlass: Decorator = (Story): ReactElement => (
  <LiquidGlassPlatform value={native.platform}>
    <Story />
  </LiquidGlassPlatform>
);

const meta = {
  ...comparisonMeta,
  title: 'Tests/Composer/ComposerControlComparison',
  globals: { mode: 'light' },
  decorators: [...comparisonMeta.decorators, withNativeGlass],
};

export default meta;

type Story = StoryObj<typeof meta>;

const modelLabel = 'Agent and model';

const agentsLabel = 'Agents: 2';

const tasksLabel = 'Background Tasks: 1';

const names = [
  'Todos',
  agentsLabel,
  tasksLabel,
  modelLabel,
  'Mode',
  'Context window',
];

function sharedGeometry(width: number): Story {
  return {
    ...SharedControls,
    beforeEach: () => settleLayout(width),
    play: async ({ canvas }) => {
      await expectFlatControls(canvas);
      await expectMaterialPolicy(canvas);

      if (width !== 390) {
        const usage = canvas.getByRole('button', { name: 'Usage' });
        await expectFlatControl(usage);
        await expect(within(usage).queryByRole('group')).toBeNull();
      }
    },
  };
}

async function expectFlatControls(
  canvas: ReturnType<typeof within>,
): Promise<void> {
  for (const name of names)
    await expectFlatControl(canvas.getByRole('button', { name }));
}

async function expectFlatControl(button: HTMLElement): Promise<void> {
  await expect(within(button).queryAllByRole('button')).toHaveLength(0);
}

export const CompactGeometry = sharedGeometry(390);

export const DesktopGeometry = sharedGeometry(1440);

const openAgents = fn();

export const AgentCountRetainsItsAction: Story = {
  ...SharedControls,
  args: {
    ...sharedControls,
    status: {
      ...sharedControls.status,
      subagents: { ...sharedControls.status.subagents, onPress: openAgents },
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: agentsLabel }));
    await expect(openAgents).toHaveBeenCalledOnce();
  },
};

export const ModelRetainsItsConfigurationOverlay: Story = {
  ...SharedControls,
  beforeEach: () => settleLayout(1440),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: modelLabel }));
    await waitFor(() =>
      expect(
        within(document.body).getByRole('dialog', { name: modelLabel }),
      ).toBeVisible(),
    );
  },
};

/*
 * No control in the Composer area stands on a material of its own: the tray and the field are already surfaces,
 * and the Composer carries no Pill anywhere (owner, 2026-12-15). Jump to latest, which floats over the Feed, is
 * the one exception and lives outside this comparison.
 */
const plainControls = [
  agentsLabel,
  tasksLabel,
  modelLabel,
  'Mode',
  'Context window',
  'Todos',
];

async function expectMaterialPolicy(
  canvas: ReturnType<typeof within>,
): Promise<void> {
  for (const name of plainControls) {
    const button = canvas.getByRole('button', { name });

    await expect(within(button).queryByRole('group')).toBeNull();
    await expect(button.closest('[role="group"]')).toBeNull();
  }
}
