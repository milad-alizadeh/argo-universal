import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { fn } from 'storybook/test';
import { ChangesEntry } from './changes-entry';
import {
  changedManyFiles,
  changedManyFilesOwnRow,
} from './changes-entry-fixtures';

const meta = {
  title: 'Changes/ChangesEntry',
  component: ChangesEntry,
  args: { ...changedManyFiles, onPress: fn() },
  argTypes: {
    summary: { control: false },
    onPress: { control: false },
  },
} satisfies Meta<typeof ChangesEntry>;

export default meta;

type Story = StoryObj<typeof meta>;

// Riding the Todos row: the totals alone, with no surface of their own.
export const BesideTheTodos: Story = { args: changedManyFiles };

// The tray's own row, where there are no Todos to ride: full width, with a disclosure to the Changes view.
export const OwnRow: Story = { args: changedManyFilesOwnRow };
