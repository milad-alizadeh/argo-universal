import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { JSX } from 'react';
import { expect, fn } from 'storybook/test';
import { ChangesEntry } from '#features/changes';
import { composerProps } from '../../../../../mocks/composer-mock';
import { todosRowId } from '../../../../../mocks/composer/composer-test-contract.test.mocks';
import { Composer } from './composer';
import {
  conversationChangesSummary,
  conversationComposer,
  conversationWithoutPlanComposer,
} from './composer-conversation-fixtures';
import { ConversationComposerPreview } from './composer-surface';

type ChangesArgs = { plan: boolean };

function PhoneComposer({ plan }: ChangesArgs): JSX.Element {
  const fixture = plan ? conversationComposer : conversationWithoutPlanComposer;

  const props = composerProps({
    ...fixture,
    changes: (place) => (
      <ChangesEntry
        summary={conversationChangesSummary}
        place={place}
        onPress={fn()}
      />
    ),
    onDraftChange: fn(),
    onAttachImages: fn(),
    onAttachFiles: fn(),
    onSend: fn(),
  });

  return (
    <ConversationComposerPreview value="ios">
      <Composer {...props} />
    </ConversationComposerPreview>
  );
}

const meta = {
  title: 'Tests/Composer/Conversation/Changes',
  args: { plan: true },
  render: (args): JSX.Element => <PhoneComposer {...args} />,
  beforeEach: (): Promise<void> => settleLayout('phone'),
} satisfies Meta<ChangesArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

const changesName = {
  name: 'Changes, 24 files, 12,000 lines added, 400 removed',
};

const trayId = 'composer-tray';

/*
 * Changes belongs to the tray, not to a surface of its own above it, whether or not there are Todos to ride. The
 * tray is the one place the Composer's foot puts what is not the field.
 */
function sitsInTheTray(plan: boolean): Story {
  return {
    args: { plan },
    play: async ({ canvas }) => {
      const changes = await canvas.findByRole('button', changesName);

      await expect(await canvas.findByTestId(trayId)).toContainElement(changes);
    },
  };
}

export const WithTodos = sitsInTheTray(true);

export const WithoutTodos = sitsInTheTray(false);

/*
 * With Todos there, Changes rides their row rather than taking one of its own. It sits beside the Todos button
 * rather than inside it: both are buttons, and a button holds no button.
 */
export const RidesTheTodosRow: Story = {
  play: async ({ canvas }) => {
    const changes = await canvas.findByRole('button', changesName);
    const todos = await canvas.findByRole('button', { name: 'Todos' });

    await expect(todos).not.toContainElement(changes);

    const row = await canvas.findByTestId(todosRowId);

    await expect(row).toContainElement(changes);
    await expect(row).toContainElement(todos);
  },
};

// Without Todos there is no row to ride, so Changes is the tray's own row and keeps its disclosure.
export const TakesTheRowWithoutTodos: Story = {
  args: { plan: false },
  play: async ({ canvas }) => {
    await expect(
      canvas.queryByRole('button', { name: 'Todos' }),
    ).not.toBeInTheDocument();

    await expect(await canvas.findByRole('button', changesName)).toBeVisible();
  },
};
