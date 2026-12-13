import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { action } from 'storybook/actions';
import { RemoveProjectAlert } from './remove-project-alert';
import { removeConfirm, removeRefused } from './remove-project-alert-fixtures';

const meta = {
  title: 'Settings/RemoveProjectAlert',
  component: RemoveProjectAlert,
  argTypes: {
    open: { control: 'boolean' },
    projectName: { control: 'text' },
    error: { control: 'text' },
    onRemove: { control: false },
    onClose: { control: false },
  },
  args: {
    ...removeConfirm,
    onRemove: action('remove Project'),
    onClose: action('close'),
  },
} satisfies Meta<typeof RemoveProjectAlert>;

export default meta;

type Story = StoryObj<typeof meta>;

// Every platform asks before a Project goes; the web preview draws the centred alert.
export const Confirm: Story = { args: removeConfirm };

// The Server refused, such as while a Session is still working, and the alert says why.
export const Refused: Story = { args: removeRefused };

// Closed, the alert draws nothing, so it has no story.
