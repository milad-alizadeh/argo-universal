import { Sheet } from '@repo/kit/primitives/overlays/sheet';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { shellTerminalActions } from './session-shell-terminal-fixtures';
import { WorkbenchRunList } from './session-workbench-run-pages';

const noChange = (): void => {};

function PhoneShells(): ReactElement {
  return (
    <Sheet
      label="Workbench"
      detents={['large']}
      contentScrolls
      open
      onOpenChange={noChange}
    >
      <Sheet.Screen name="runs" title="Runs" keepsHeaderInset>
        <WorkbenchRunList
          runs={shellTerminalActions}
          onOpenTerminal={noChange}
        />
      </Sheet.Screen>
    </Sheet>
  );
}

const meta = {
  title: 'Screens/Sessions/Session/PhoneShells',
  tags: ['!autodocs'],
  parameters: { screenPreview: true },
  render: PhoneShells,
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const RunsWithShells: Story = {};
