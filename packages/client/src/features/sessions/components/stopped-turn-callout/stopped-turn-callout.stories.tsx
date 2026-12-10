import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { fn } from 'storybook/test';
import { StoppedTurnCallout } from './stopped-turn-callout';

const meta = {
  title: 'Sessions/StoppedTurnCallout',
  component: StoppedTurnCallout,
  argTypes: {
    tone: { control: 'select', options: ['danger', 'warning', 'neutral'] },
    onRetry: { control: false },
  },
  args: { reason: 'The Server restarted during this Turn', onRetry: fn() },
} satisfies Meta<typeof StoppedTurnCallout>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

// An error the Agent gave no words for.
export const TitleOnly: Story = { args: { reason: undefined } };

// The person stopped the Turn themselves.
export const Stopped: Story = {
  args: {
    title: 'Turn stopped',
    tone: 'neutral',
    reason: 'You stopped after 1m 20s',
  },
};

// The Agent stopped at its output limit.
export const OutputLimit: Story = {
  args: {
    tone: 'warning',
    reason: 'Stopped at the output limit',
  },
};
