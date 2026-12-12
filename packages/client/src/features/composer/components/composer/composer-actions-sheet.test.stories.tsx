import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { useState, type ReactElement } from 'react';
import { expect, fn, waitFor, within } from 'storybook/test';
import {
  configuration,
  currentModel,
  otherModel,
} from '../composer-configuration/picker-story-fixtures';
import { ComposerActionsSheet } from './composer-actions-sheet';

const actionsButton = 'Composer actions';

const startShare = fn();

const chooseOption = fn();

function ComposerActions({
  shareable = false,
}: {
  shareable?: boolean;
}): ReactElement {
  const [permission, setPermission] = useState('auto');
  // The recorded Agent's options, with this story's own Permission in place of its mode.
  const [options, setOptions] = useState(() =>
    configuration.configOptions.filter((option) => option.category !== 'mode'),
  );

  return (
    <ComposerActionsSheet
      wide={false}
      inactive={false}
      field={{ attach: fn(), focus: fn(), insertWord: fn() }}
      props={{
        onAttachImages: fn(),
        onAttachCamera: fn(),
        onAttachFiles: fn(),
        slashCommands: [{ name: 'review', description: 'Review the branch' }],
        screenShare: shareable
          ? { sharing: false, active: false, onStart: startShare, onStop: fn() }
          : undefined,
        configuration: {
          ...configuration,
          configOptions: [
            ...options,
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
          onConfigChange: (id, value) => {
            chooseOption(id, value);

            if (id === 'mode') return setPermission(String(value));

            setOptions((current) =>
              current.map((option) =>
                option.configId === id && option.type === 'select'
                  ? { ...option, currentValue: String(value) }
                  : option,
              ),
            );
          },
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

const above = (upper: HTMLElement, lower: HTMLElement): boolean =>
  upper.getBoundingClientRect().bottom <= lower.getBoundingClientRect().top;

// Add holds the camera, files and photos; Agents and Models sits above Permission; the sheet has no Commands row.
export const AttachmentActions: Story = {
  play: async ({ canvas, userEvent }) => {
    const body = within(document.body);
    await userEvent.click(canvas.getByRole('button', { name: actionsButton }));
    const camera = await body.findByRole('button', { name: 'Camera' });
    const photos = body.getByRole('button', { name: 'Photos' });

    await expect(body.getByText('Add')).toBeVisible();
    await expect(camera).toBeVisible();
    await expect(body.getByRole('button', { name: 'Files' })).toBeVisible();
    await expect(photos).toBeVisible();
    await expect(
      body.queryByRole('button', { name: 'Commands' }),
    ).not.toBeInTheDocument();

    const agents = body.getByRole('link', { name: /Agents and Models/ });
    const permission = body.getByRole('link', { name: /Permission/ });

    await expect(above(photos, agents)).toBe(true);
    await expect(above(agents, permission)).toBe(true);
  },
};

// Where the Device can share its screen, the sheet offers it under Photos, and choosing it asks the system.
export const ShareScreen: Story = {
  args: { shareable: true },
  play: async ({ canvas, userEvent }) => {
    const body = within(document.body);
    await userEvent.click(canvas.getByRole('button', { name: actionsButton }));
    const share = await body.findByRole('button', { name: 'Share screen' });

    await expect(
      above(body.getByRole('button', { name: 'Photos' }), share),
    ).toBe(true);
    await expect(
      above(share, body.getByRole('link', { name: /Agents and Models/ })),
    ).toBe(true);
    await userEvent.click(share);
    await waitFor(() => expect(startShare).toHaveBeenCalledOnce());
  },
};

// Agents and Models opens on the same sheet, and its Model row pushes the models beside it there.
export const AgentsAndModelsPage: Story = {
  play: async ({ canvas, userEvent }) => {
    const body = within(document.body);
    const open = canvas.getByRole('button', { name: actionsButton });

    await userEvent.click(open);
    await userEvent.click(
      await body.findByRole('link', {
        name: new RegExp(`Agents and Models.*${currentModel}`),
      }),
    );
    await userEvent.click(
      await body.findByRole('button', { name: /^Model,/ }),
    );
    await userEvent.click(
      await body.findByRole('radio', { name: otherModel }),
    );
    await waitFor(() => expect(chooseOption).toHaveBeenCalled());
    await expect(body.getAllByRole('dialog')).toHaveLength(1);
  },
};
