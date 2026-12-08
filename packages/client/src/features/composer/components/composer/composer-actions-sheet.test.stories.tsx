import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { useState, type ReactElement } from 'react';
import { expect, fn, waitFor, within } from 'storybook/test';
import { configuration } from '../composer-configuration/picker-story-fixtures';
import { ComposerActionsSheet } from './composer-actions-sheet';

const actionsButton = 'Composer actions';

const startShare = fn();

function ComposerActions({
  shareable = false,
}: {
  shareable?: boolean;
}): ReactElement {
  const [permission, setPermission] = useState('auto');

  return (
    <ComposerActionsSheet
      wide={false}
      inactive={false}
      field={{ attach: fn(), focus: fn(), insertWord: fn() }}
      props={{
        onAttachImages: fn(),
        onAttachCamera: fn(),
        onAttachFiles: fn(),
        screenShare: shareable
          ? { sharing: false, active: false, onStart: startShare, onStop: fn() }
          : undefined,
        configuration: {
          ...configuration,
          configOptions: [
            {
              type: 'select',
              configId: 'mode',
              category: 'mode',
              name: 'Mode',
              currentValue: permission,
              options: [
                { value: 'auto', name: 'Auto review' },
                { value: 'workspace', name: 'Workspace access' },
              ],
            },
          ],
          onConfigChange: (_id, value) => setPermission(String(value)),
        },
      }}
    />
  );
}

const meta = {
  title: 'Tests/Composer/ActionsSheet',
  component: ComposerActions,
  beforeEach: (): Promise<void> => settleLayout('phone'),
} satisfies Meta<typeof ComposerActions>;

export default meta;

type Story = StoryObj<typeof meta>;

export const PermissionShowsConfirmedValue: Story = {
  play: async ({ canvas, userEvent }) => {
    const body = within(document.body);
    const open = canvas.getByRole('button', { name: actionsButton });

    await userEvent.click(open);
    await userEvent.click(
      await body.findByRole('link', { name: /Permission.*Auto review/ }),
    );
    await userEvent.click(
      await body.findByRole('radio', { name: 'Workspace access' }),
    );
    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull());
    await userEvent.click(open);
    await expect(
      await body.findByRole('link', { name: /Permission.*Workspace access/ }),
    ).toBeVisible();
  },
};

export const AttachmentActions: Story = {
  play: async ({ canvas, userEvent }) => {
    const body = within(document.body);
    await userEvent.click(canvas.getByRole('button', { name: actionsButton }));
    await expect(
      await body.findByRole('button', { name: 'Camera' }),
    ).toBeVisible();
    await expect(body.getByRole('button', { name: 'Add files' })).toBeVisible();
    await expect(body.getByRole('button', { name: 'Photos' })).toBeVisible();
  },
};

// Where the Device can share its screen, the sheet offers it, and choosing it asks the system.
export const ShareScreen: Story = {
  args: { shareable: true },
  play: async ({ canvas, userEvent }) => {
    const body = within(document.body);
    await userEvent.click(canvas.getByRole('button', { name: actionsButton }));
    await userEvent.click(
      await body.findByRole('button', { name: 'Share screen' }),
    );
    await waitFor(() => expect(startShare).toHaveBeenCalledOnce());
  },
};
