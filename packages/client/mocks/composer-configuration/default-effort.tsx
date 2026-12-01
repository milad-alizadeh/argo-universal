import type { SessionConfigOption } from '@repo/contracts';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import { PortalProvider } from '@repo/kit/primitives/overlays/portal';
import { createRoot } from 'react-dom/client';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { expect, fn, waitFor } from 'storybook/test';
import { ComposerAgentModelControl } from '../../src/features/composer/components/composer-configuration/composer-configuration';
import { findEffortControl } from '../composer/configure.test.mocks';
import {
  agentModelLabel,
  type Story,
  type Configuration,
  type PlayContext,
} from './common';
import {
  assertDefaultEffort,
  assertCommittedDefaultEffort,
  type DefaultEffortScenario,
} from './default-effort-assertions';
import {
  defaultEffortCases,
  type DefaultEffortCase,
} from './default-effort-cases';

export function defaultEffort(width: number, agentIndex: number): Story {
  const recorded = defaultEffortCases[agentIndex];

  if (!recorded)
    throw new Error('Recorded catalog needs two Agents with effort.');

  return {
    args: { configuration: recorded.configuration },
    render: () => (
      <View testID="controlled-configuration" className="w-full p-4" />
    ),
    play: (context) => testDefaultEffort(context, { width, recorded }),
  };
}

async function testDefaultEffort(
  context: PlayContext,
  scenario: DefaultEffortScenario,
): Promise<void> {
  const root = createRoot(
    context.canvas.getByTestId('controlled-configuration'),
  );

  const controlled = controlledConfiguration(root);

  try {
    await runDefaultEffort(context, scenario, controlled);
  } finally {
    root.unmount();
  }
}

interface ControlledConfiguration {
  render: (configuration: Configuration) => void;
  onConfigChange: Configuration['onConfigChange'];
}

async function runDefaultEffort(
  context: PlayContext,
  scenario: DefaultEffortScenario,
  controlled: ControlledConfiguration,
): Promise<void> {
  controlled.render(scenario.recorded.configuration);
  const controls = await openDefaultEffort(context, scenario.width);
  await assertDefaultEffort(
    controls.segmented,
    scenario.recorded,
    controlled.onConfigChange,
  );
  controlled.render(committedDefaultEffort(scenario.recorded));
  await assertCommittedDefaultEffort(controls, scenario);
}

function renderControlledConfiguration(
  root: ReturnType<typeof createRoot>,
  configuration: Configuration,
  onConfigChange: Configuration['onConfigChange'],
): void {
  const observed = { ...configuration, onConfigChange };

  root.render(
    <SafeAreaProvider>
      <PortalProvider>
        <ComposerAgentModelControl disabled={false} configuration={observed} />
      </PortalProvider>
    </SafeAreaProvider>,
  );
}

async function openDefaultEffort(
  { canvas, userEvent }: PlayContext,
  width: number,
): Promise<{ trigger: HTMLElement; segmented: HTMLElement }> {
  await settleLayout(width);
  const trigger = await canvas.findByRole('button', { name: agentModelLabel });
  await userEvent.click(trigger);

  const segmented = await findEffortControl();

  await waitFor(() => expect(segmented).toBeVisible());

  return { trigger, segmented };
}

function committedDefaultEffort({
  configuration,
  configId,
  selected,
}: DefaultEffortCase): Configuration {
  return {
    ...configuration,
    configOptions: configuration.configOptions.map((option) =>
      committedOption(option, { configId, selected }),
    ),
  };
}

function committedOption(
  option: SessionConfigOption,
  recorded: Pick<DefaultEffortCase, 'configId' | 'selected'>,
): SessionConfigOption {
  return option.configId === recorded.configId && option.type === 'select'
    ? { ...option, currentValue: recorded.selected.value }
    : option;
}

function controlledConfiguration(
  root: ReturnType<typeof createRoot>,
): ControlledConfiguration {
  const onConfigChange = fn();

  const render = (configuration: Configuration): void =>
    renderControlledConfiguration(root, configuration, onConfigChange);

  return { render, onConfigChange };
}
