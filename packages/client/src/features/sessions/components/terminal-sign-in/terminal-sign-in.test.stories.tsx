import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, fn, within } from 'storybook/test';
import { TerminalSignIn } from './terminal-sign-in';
import { terminalSignIn } from './terminal-sign-in-fixtures';

const meta = {
  title: 'Tests/Sessions/TerminalSignIn',
  component: TerminalSignIn,
  args: {
    ...terminalSignIn,
    terminal: { onOutput: fn(() => () => {}), onInput: fn(), onFailure: fn() },
    onClose: fn(),
  },
} satisfies Meta<typeof TerminalSignIn>;

export default meta;

type Story = StoryObj<typeof meta>;

export const OpensPrintedPage: Story = {
  args: { onOpenPage: fn() },
  play: async ({ canvasElement, args, userEvent }) => {
    const canvas = within(canvasElement.ownerDocument.body);

    await userEvent.click(
      await canvas.findByRole('button', { name: 'Open sign-in page' }),
    );
    await expect(args.onOpenPage).toHaveBeenCalledOnce();
  },
};

export const NoPageYet: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);

    await canvas.findByRole('heading', { name: terminalSignIn.title });
    await expect(
      canvas.queryByRole('button', { name: 'Open sign-in page' }),
    ).not.toBeInTheDocument();
  },
};
