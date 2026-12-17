import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { fn } from 'storybook/test';
import { TrustCallout } from './trust-callout';

const meta = {
  title: 'Sessions/TrustCallout',
  component: TrustCallout,
  // TrustCalloutProps is declared in types/session-callout.ts, which react-docgen cannot follow.
  argTypes: {
    path: { control: 'text', description: 'The folder the Agent refused.' },
    pending: { control: 'boolean' },
    declined: { control: 'boolean' },
    onTrust: { control: false },
    onDecline: { control: false },
  },
  args: {
    path: '/Users/me/Developer/app',
    pending: false,
    declined: false,
    onTrust: fn(),
    onDecline: fn(),
  },
} satisfies Meta<typeof TrustCallout>;

export default meta;

type Story = StoryObj<typeof meta>;

// The Agent refused a folder: Trust or Don't Trust.
export const Asking: Story = {};

// Trust is being saved before the Session opens again.
export const Saving: Story = { args: { pending: true } };

// The owner said no: the callout says so and keeps only Trust.
export const Declined: Story = { args: { declined: true } };
