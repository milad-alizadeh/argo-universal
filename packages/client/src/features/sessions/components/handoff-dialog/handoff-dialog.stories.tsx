import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { action } from 'storybook/actions';
import { HandoffDialog } from './handoff-dialog';
import {
  handingOff,
  limitReached,
  noAgentLeft,
  turnRunning,
  summaryHandover,
} from './handoff-dialog-fixtures';

const meta = {
  title: 'Sessions/HandoffDialog',
  component: HandoffDialog,
  argTypes: {
    open: { control: 'boolean' },
    pending: { control: 'boolean' },
    turnRunning: { control: 'boolean' },
    agents: { control: false },
    source: { control: false },
    onSelect: { control: false },
    onHandoff: { control: false },
    onClose: { control: false },
  },
  args: {
    ...summaryHandover,
    onSelect: action('select Agent'),
    onHandoff: action('handoff'),
    onClose: action('close'),
  },
} satisfies Meta<typeof HandoffDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

// The Session's Agent writes a summary, and the chosen Agent continues from it.
export const SummaryHandover: Story = { args: summaryHandover };

// The Session's Agent is out of credit: its row is disabled, and the warning names the cost of reading the whole Session.
export const LimitReached: Story = { args: limitReached };

// No Agent has credit, so Handoff stays disabled.
export const NoAgentLeft: Story = { args: noAgentLeft };

export const TurnRunning: Story = { args: turnRunning };

// The summary Turn runs: Handoff is disabled until the new Session opens.
export const HandingOff: Story = { args: handingOff };

// Closed, the dialog draws nothing, so it has no story.
