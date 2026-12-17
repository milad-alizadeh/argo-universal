import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { fn } from 'storybook/test';
import { TerminalSignIn, type TerminalSignInProps } from './terminal-sign-in';
import { loginPrompt, terminalSignIn } from './terminal-sign-in-fixtures';

const output: TerminalSignInProps['terminal']['onOutput'] = (
  cursor,
  receive,
) => {
  if (!cursor)
    receive({ cursor: loginPrompt.length, output: loginPrompt, closed: false });

  return () => {};
};

const meta = {
  title: 'Sessions/TerminalSignIn',
  component: TerminalSignIn,
  // TerminalSignInProps is declared in types/session-callout.ts, which react-docgen cannot follow.
  argTypes: {
    title: { control: 'text', description: "The sign-in method's name." },
    terminal: {
      control: false,
      description:
        "The login command's output, and what this Device types back.",
    },
    onClose: { control: false },
    onOpenPage: {
      control: false,
      description:
        "Opens the page the sign-in printed in this Device's browser; absent until it has printed one.",
    },
  },
  args: {
    ...terminalSignIn,
    terminal: { onOutput: fn(output), onInput: fn(), onFailure: fn() },
    onClose: fn(),
  },
} satisfies Meta<typeof TerminalSignIn>;

export default meta;

type Story = StoryObj<typeof meta>;

// The Agent's login command running on the Server: a panel under the Composer on a wide window, a sheet on a phone.
export const SigningIn: Story = { args: terminalSignIn };

// The sign-in has printed its page, which this Device opens itself, as a phone away from the Server does.
export const PagePrinted: Story = {
  args: { ...terminalSignIn, onOpenPage: fn() },
};
