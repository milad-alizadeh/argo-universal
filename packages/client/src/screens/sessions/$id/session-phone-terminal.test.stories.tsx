import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { expect, within } from 'storybook/test';
import { useSessionPanels } from '#features/sessions';
import { PhoneTerminalView } from './session-phone-terminal';
import {
  outputText,
  runActions,
  webRun,
} from './session-run-inspector-fixtures';
import { runTabKey } from './session-terminal-keys';

const top = 110;

const tabKey = runTabKey(webRun.name);

function UnderHeader(): ReactElement {
  const panels = useSessionPanels([tabKey]);

  return (
    <View className="flex-1">
      <View
        testID="header"
        className="absolute inset-x-0 top-0"
        style={{ height: top }}
      />
      <PhoneTerminalView
        controls={runActions}
        panels={panels}
        tabKey={tabKey}
        top={top}
      />
    </View>
  );
}

const meta = {
  title: 'Tests/Screens/Sessions/Session/PhoneTerminal',
  parameters: { screenPreview: true },
  beforeEach: (): Promise<void> => settleLayout('phone'),
  render: UnderHeader,
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const KeepsRunOutputBelowTheFloatingHeader: Story = {
  play: async ({ canvas }) => {
    const header = canvas.getByTestId('header');

    const picker = await canvas.findByRole('button', {
      name: `Terminal, ${webRun.name}`,
    });

    const terminal = await canvas.findByRole('region', {
      name: `${webRun.name} Terminal`,
    });

    const line = await within(terminal).findByText(outputText);

    await expect(picker.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      header.getBoundingClientRect().bottom,
    );
    await expect(line.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      picker.getBoundingClientRect().bottom,
    );
    await expect(line.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      terminal.getBoundingClientRect().bottom,
    );
  },
};
