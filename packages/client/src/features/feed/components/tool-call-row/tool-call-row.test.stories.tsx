import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, waitFor, within } from 'storybook/test';
import { completedRead, readMocks } from '../tool-call.mocks';
import { ToolCallRow } from './tool-call-row';
import {
  commandWithoutOutput,
  failedArgoOperation,
  rawToolCall,
  toolCallWithoutOutput,
} from './tool-call-row-fixtures';

const meta = {
  title: 'Tests/Feed/ToolCallRow',
  component: ToolCallRow,
  args: { row: completedRead },
} satisfies Meta<typeof ToolCallRow>;

export default meta;

type Story = StoryObj<typeof meta>;

const readTitle = 'Read /project/hello.txt';

export const ReadFile: Story = {
  play: async ({ canvas, userEvent }) => {
    await settleLayout('phone');

    const row = canvas.getByRole('button', {
      name: readTitle,
    });

    await expect(row).toBeVisible();
    await expect(canvas.queryByText('Explored')).not.toBeInTheDocument();
    await expect(
      canvas.queryByText('hello.txt', { exact: true }),
    ).not.toBeInTheDocument();
    await expect(canvas.queryByText(/hello world/)).not.toBeInTheDocument();
    await userEvent.click(row);
    await expect(canvas.getByText(/hello world/)).toBeVisible();
    await expect(canvas.getByText('hello.txt', { exact: true })).toBeVisible();
    await userEvent.click(row);
    await waitFor(() =>
      expect(canvas.queryByText(/hello world/)).not.toBeInTheDocument(),
    );
  },
};

// A call with nothing to show yet draws no chevron and does not open.
export const WithoutOutput: Story = {
  args: toolCallWithoutOutput,
  play: async ({ canvas }) => {
    await settleLayout('phone');

    const row = canvas.getByRole('button', {
      name: readTitle,
    });

    await expect(
      canvas.queryByTestId('icon-chevron-right'),
    ).not.toBeInTheDocument();
    await expect(row).toBeDisabled();
  },
};

export const AgentParity: Story = {
  render: () => (
    <>
      {readMocks.map(({ agent, row }) => (
        <ToolCallRow key={agent} row={row} />
      ))}
    </>
  ),
  play: async ({ canvas, userEvent }) => {
    await settleLayout('phone');

    for (const [label, output] of [
      [readTitle, /hello world/],
      ['Read /repo/app.txt', /alpha\nbeta/],
    ] as const) {
      const row = canvas.getByRole('button', { name: label });
      await expect(
        canvas.queryByText(output, { normalizer: (value) => value }),
      ).not.toBeInTheDocument();
      await userEvent.click(row);
      await expect(
        canvas.getByText(output, { normalizer: (value) => value }),
      ).toBeVisible();
      await userEvent.click(row);
    }
  },
};

// A command with no output yet shows its command line, not its raw input (#2044).
export const CommandWithoutOutput: Story = {
  args: commandWithoutOutput,
  play: async ({ canvas, userEvent }) => {
    await settleLayout(layoutWidths.wide);
    await userEvent.click(
      canvas.getByRole('button', { name: /^Verify the build/ }),
    );
    await expect(canvas.getByText('Shell')).toBeVisible();
    await expect(canvas.getByTestId('code-text')).toHaveTextContent(
      '$ pnpm verify',
    );
    await expect(canvas.queryByText('Input')).not.toBeInTheDocument();
    await expect(canvas.queryByText(/timeout/)).not.toBeInTheDocument();
  },
};

// An MCP call with no content blocks shows its raw input and output, each under its own caption.
export const RawInputAndOutput: Story = {
  args: rawToolCall,
  play: async ({ canvas }) => {
    await settleLayout(layoutWidths.wide);
    await expect(canvas.getByText('Input')).toBeVisible();
    await expect(canvas.getByText('Output')).toBeVisible();
    const [input, output] = canvas.getAllByTestId('code-text');
    await expect(input).toHaveTextContent('"issue": 1918');
    await expect(output).toHaveTextContent('"title": "Live detail"');
    await expect(canvas.queryByText('Shell')).not.toBeInTheDocument();
  },
};

// Input and output wrap inside their cards: nothing scrolls or spills sideways.
export const RawOutputWraps: Story = {
  args: failedArgoOperation,
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const scrolls = canvas.getAllByTestId('code-scroll');

    await expect(scrolls.length).toBeGreaterThan(0);

    for (const scroll of scrolls) {
      const box = scroll.getBoundingClientRect();

      for (const text of within(scroll).getAllByTestId('code-text')) {
        const textBox = text.getBoundingClientRect();

        await expect(textBox.right).toBeLessThanOrEqual(box.right + 0.5);
      }
    }

    await expect(canvas.getByText(/none ended in time/)).toBeVisible();
  },
};
