import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { fn } from 'storybook/test';
import { PairPageView } from './pair-page-view';

const meta = {
  title: 'Screens/Settings/PairPageView',
  component: PairPageView,
  parameters: { screenPreview: true },
  args: {
    kind: 'waiting',
    serverName: 'Studio PC',
    onAction: fn(),
  },
  argTypes: {
    kind: {
      control: 'select',
      options: [
        'finding',
        'waiting',
        'expired',
        'declined',
        'unanswered',
        'not-found',
        'connection-failed',
      ],
    },
    serverName: { control: 'text' },
    onAction: { control: false },
  },
} satisfies Meta<typeof PairPageView>;

export default meta;

type Story = StoryObj<typeof meta>;

// The Server holds this Device until the owner answers, so the phone has nothing to do but wait or cancel.
export const WaitingForApproval: Story = {};

export const ExpiredCode: Story = { args: { kind: 'expired' } };

export const Declined: Story = { args: { kind: 'declined' } };

export const Unanswered: Story = { args: { kind: 'unanswered' } };

export const ServerNotFound: Story = { args: { kind: 'not-found' } };

// A code that was typed names no camera: the way on is a new code to type.
export const TypedCodeExpired: Story = {
  args: { kind: 'expired', way: 'type' },
};

export const TypedServerNotFound: Story = {
  args: { kind: 'not-found', way: 'type' },
};

const connectionError = 'No answer at ws://studio.tailnet.ts.net:7337/channel';

export const ConnectionFailed: Story = {
  args: {
    kind: 'connection-failed',
    message: connectionError,
  },
};
