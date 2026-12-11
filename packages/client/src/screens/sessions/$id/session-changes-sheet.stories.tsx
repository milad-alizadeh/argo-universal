import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import {
  ChangesInspectorStory,
  changedFiles,
  longChangedFiles,
} from './session-changes-sheet.mocks';

const meta = {
  title: 'Screens/Sessions/Session/ChangesSheet',
  component: ChangesInspectorStory,
  tags: ['!autodocs'],
  parameters: { screenPreview: true },
  globals: { mode: 'light', viewport: { value: 'phone' } },
  args: { changes: changedFiles },
} satisfies Meta<typeof ChangesInspectorStory>;

export default meta;

type Story = StoryObj<typeof meta>;

// A phone's Changes sheet: the Checkout's changed files alone.
export const FilesOnly: Story = {};

// Many long files with lines wider than the phone: headers stick as the list scrolls, and each diff scrolls sideways.
export const LongFiles: Story = { args: { changes: longChangedFiles } };
