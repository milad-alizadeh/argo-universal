import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { action } from 'storybook/actions';
import { LimitReachedNotice } from './limit-reached-notice';
import {
  anotherAgentHasCredit,
  noAgentSuggested,
} from './limit-reached-notice-fixtures';

const meta = {
  title: 'Feed/LimitReachedNotice',
  component: LimitReachedNotice,
  argTypes: {
    agentName: { control: 'text' },
    limitLabel: { control: 'text' },
    resets: { control: 'text' },
    suggested: { control: false },
    onHandoff: { control: false },
  },
  args: { ...anotherAgentHasCredit, onHandoff: action('handoff') },
} satisfies Meta<typeof LimitReachedNotice>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AnotherAgentHasCredit: Story = { args: anotherAgentHasCredit };

export const NoAgentSuggested: Story = { args: noAgentSuggested };
