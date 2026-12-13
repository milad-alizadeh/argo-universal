import { configurationChoices } from '@repo/contracts';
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

const modelOption = configuration.configOptions.find(
  (option) => option.category === 'model' && option.type === 'select',
);

const otherModelChoice =
  modelOption?.type === 'select'
    ? configurationChoices(modelOption).find((choice) =>
        choice.name.includes(otherModel),
      )
    : undefined;

if (!modelOption || !otherModelChoice)
  throw new Error(`Recorded catalog needs a model option with ${otherModel}.`);

const modelConfigId = modelOption.configId;

const otherModelValue = otherModelChoice.value;

const modelRow = /^Model,/;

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
  beforeEach: (): Promise<void> => {
    chooseOption.mockClear();
    startShare.mockClear();

    return settleLayout('phone');
  },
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

// Add holds the camera, files and photos in that order, and the sheet has no Commands row.
export const AddSection: Story = {
  play: async ({ canvas, userEvent }) => {
    const body = within(document.body);
    await userEvent.click(canvas.getByRole('button', { name: actionsButton }));
    const camera = await body.findByRole('button', { name: 'Camera' });
    const files = body.getByRole('button', { name: 'Files' });
    const photos = body.getByRole('button', { name: 'Photos' });

    await expect(body.getByText('Add')).toBeVisible();
    // Add is a section header like Agent and model's, not a row nested in a card of its own.
    await expect(
      body.getByText('Add').getBoundingClientRect().left,
    ).toBeCloseTo(
      body.getByText('Agent and model').getBoundingClientRect().left,
      0,
    );
    await expect(above(camera, files)).toBe(true);
    await expect(above(files, photos)).toBe(true);
    await expect(
      body.queryByRole('button', { name: 'Commands' }),
    ).not.toBeInTheDocument();
  },
};

// The Agent and model rows sit in the sheet itself, under their header, after Add and with Permission last.
export const AgentAndModelAbovePermission: Story = {
  play: async ({ canvas, userEvent }) => {
    const body = within(document.body);
    await userEvent.click(canvas.getByRole('button', { name: actionsButton }));
    const photos = await body.findByRole('button', { name: 'Photos' });
    const header = body.getByText('Agent and model');
    const model = body.getByRole('button', { name: modelRow });
    const permission = body.getByRole('link', { name: /Permission/ });

    await expect(above(photos, header)).toBe(true);
    await expect(above(header, model)).toBe(true);
    await expect(above(model, permission)).toBe(true);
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
      above(share, body.getByRole('button', { name: modelRow })),
    ).toBe(true);
    await userEvent.click(share);
    await waitFor(() => expect(startShare).toHaveBeenCalledOnce());
  },
};

// The Model row pushes the models beside it on the same sheet.
export const ModelPage: Story = {
  play: async ({ canvas, userEvent }) => {
    const body = within(document.body);
    const open = canvas.getByRole('button', { name: actionsButton });

    await userEvent.click(open);
    await userEvent.click(
      await body.findByRole('button', {
        name: new RegExp(`^Model,.*${currentModel}`),
      }),
    );
    await userEvent.click(await body.findByRole('radio', { name: otherModel }));
    await waitFor(() =>
      expect(chooseOption).toHaveBeenCalledWith(modelConfigId, otherModelValue),
    );
    await expect(body.getAllByRole('dialog')).toHaveLength(1);
  },
};
