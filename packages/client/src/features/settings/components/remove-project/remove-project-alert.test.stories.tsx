import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, fn, waitFor, within } from 'storybook/test';
import { RemoveProjectAlert, removeProjectCopy } from './remove-project-alert';
import { removeConfirm, removeRefused } from './remove-project-alert-fixtures';

const onRemove = fn();

const onClose = fn();

const meta = {
  title: 'Tests/Settings/RemoveProjectAlert',
  component: RemoveProjectAlert,
  args: { ...removeConfirm, onRemove, onClose },
  beforeEach: async (): Promise<void> => {
    onRemove.mockClear();
    onClose.mockClear();
    await settleLayout('phone');
  },
} satisfies Meta<typeof RemoveProjectAlert>;

export default meta;

type Story = StoryObj<typeof meta>;

const body = within(document.body);

async function openAlert(): Promise<ReturnType<typeof within>> {
  return within(
    await body.findByRole('dialog', {
      name: removeProjectCopy.title(removeConfirm.projectName),
    }),
  );
}

// The alert names the Project and says its Sessions are archived and its folder stays.
export const SaysWhatRemovingKeeps: Story = {
  play: async () => {
    const alert = await openAlert();
    await waitFor(() =>
      expect(alert.getByText(removeProjectCopy.message)).toBeVisible(),
    );
  },
};

// A refusal is said in place of the usual message.
export const SaysWhyTheServerRefused: Story = {
  args: removeRefused,
  play: async () => {
    const alert = await openAlert();
    await waitFor(() =>
      expect(alert.getByText(removeRefused.error)).toBeVisible(),
    );
    await expect(
      alert.queryByText(removeProjectCopy.message),
    ).not.toBeInTheDocument();
  },
};

// Remove removes the Project and closes the alert.
export const RemoveRemoves: Story = {
  play: async ({ userEvent }) => {
    const alert = await openAlert();
    await userEvent.click(
      alert.getByRole('button', { name: removeProjectCopy.remove }),
    );
    await expect(onRemove).toHaveBeenCalledOnce();
    await expect(onClose).toHaveBeenCalledOnce();
  },
};

// Cancel keeps the Project.
export const CancelKeeps: Story = {
  play: async ({ userEvent }) => {
    const alert = await openAlert();
    await userEvent.click(
      alert.getByRole('button', { name: removeProjectCopy.cancel }),
    );
    await expect(onClose).toHaveBeenCalledOnce();
    await expect(onRemove).not.toHaveBeenCalled();
  },
};
