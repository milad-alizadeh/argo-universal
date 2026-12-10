import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { fn } from 'storybook/test';
import { StoppedTurnCallout } from './stopped-turn-callout';
import {
  outputLimitCallout,
  restartedCallout,
  stoppedCallout,
  titleOnlyCallout,
} from './stopped-turn-callout-fixtures';

const meta = {
  title: 'Sessions/StoppedTurnCallout',
  component: StoppedTurnCallout,
  argTypes: {
    tone: { control: 'select', options: ['danger', 'warning', 'neutral'] },
    onRetry: { control: false },
  },
  args: { ...restartedCallout, onRetry: fn() },
} satisfies Meta<typeof StoppedTurnCallout>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

// An error the Agent gave no words for.
export const TitleOnly: Story = { args: titleOnlyCallout };

// The person stopped the Turn themselves.
export const Stopped: Story = { args: stoppedCallout };

// The Agent stopped at its output limit.
export const OutputLimit: Story = { args: outputLimitCallout };
