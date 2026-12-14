import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { JSX } from 'react';
import { View } from 'react-native';
import { contextPercent, type ComposerContext } from '../../utils/status';
import { ContextContent } from './context-content';

// The Context window's detail as the popover draws it: totals, the meter with the smart zone's edge, and the zones.
function ContextDetail({ context }: { context: ComposerContext }): JSX.Element {
  return (
    <View className="w-80 rounded-xl bg-card">
      <ContextContent
        context={context}
        percent={contextPercent(context)}
        close={(): void => {}}
      />
    </View>
  );
}

const meta = {
  title: 'Composer/ContextContent',
  component: ContextDetail,
  args: { context: { used: 60_000, size: 200_000 } },
  argTypes: { context: { control: false } },
} satisfies Meta<typeof ContextDetail>;

export default meta;

type Story = StoryObj<typeof meta>;

// 60k of a 200k window: inside the smart zone, which ends at 100k tokens whatever the window.
export const InsideSmartZone: Story = {};

// 170k of 200k: past the smart zone.
export const PastSmartZone: Story = {
  args: { context: { used: 170_000, size: 200_000 } },
};

// 60k of a 1M window: the smart zone's edge sits at a tenth of the meter.
export const LargeWindow: Story = {
  args: { context: { used: 60_000, size: 1_000_000 } },
};
