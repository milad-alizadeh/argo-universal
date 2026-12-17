import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { fn, within } from 'storybook/test';
import { configuration } from '../composer-configuration/picker-story-fixtures';
import { ComposerActionsSheet } from './composer-actions-sheet';
import {
  contextAndUsage,
  nearTheLimit,
} from './composer-actions-sheet-fixtures';

const meta = {
  title: 'Composer/ComposerActionsSheet',
  component: ComposerActionsSheet,
  args: {
    wide: false,
    inactive: false,
    conversation: true,
    field: { attach: fn(), focus: fn(), insertWord: fn() },
    props: {
      onAttachImages: fn(),
      onAttachCamera: fn(),
      onAttachFiles: fn(),
      configuration: { ...configuration, onConfigChange: fn() },
    },
  },
  argTypes: {
    props: { control: false },
    field: { control: false },
    context: { control: false },
    usage: { control: false },
  },
} satisfies Meta<typeof ComposerActionsSheet>;

export default meta;

type Story = StoryObj<typeof meta>;

// The closed plus button draws the same either way, so each story opens the sheet.
const open: Story['play'] = async ({ canvas, userEvent }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Attach' }));
};

// The sheet's own stories scroll to its last section, where Usage is.
const openSheet: Story['play'] = async (context) => {
  await open(context);
  const section = await within(document.body).findByText('Context and usage');

  section.scrollIntoView({ block: 'start' });
};

const openUsage: Story['play'] = async (context) => {
  await open(context);
  await context.userEvent.click(
    await within(document.body).findByRole('link', { name: /^Usage,/ }),
  );
  await within(document.body).findByText('you@work.com');
};

// Full height: Add, the Agent and model rows, then Context and usage, its Usage row read from the 5-hour limit.
export const ContextAndUsage: Story = {
  args: contextAndUsage,
  play: openSheet,
};

// Usage pushes the limits onto the sheet's own stack, with Back to the sheet.
export const UsagePage: Story = {
  args: contextAndUsage,
  play: openUsage,
};

// Past 90%, the Usage row's ring and value turn red.
export const NearTheLimit: Story = { args: nearTheLimit, play: openSheet };

// On the page, the nearly spent limit's meter fills in red.
export const UsagePageNearTheLimit: Story = {
  args: nearTheLimit,
  play: openUsage,
};
