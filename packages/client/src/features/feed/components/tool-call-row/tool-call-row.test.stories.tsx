import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, waitFor, within } from 'storybook/test';
import { completedRead, readMocks } from '../tool-call.mocks';
import { ToolCallRow } from './tool-call-row';
import {
  commandWithRawOutput,
  commandWithoutOutput,
  failedArgoOperation,
  failedRead,
  leasedArgoOperation,
  rawToolCall,
  readWithRawOutput,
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

// A command that reported its output only raw still shows it under the command line.
export const CommandRawOutputShows: Story = {
  args: commandWithRawOutput,
  play: async ({ canvas }) => {
    await settleLayout('phone');
    await expect(canvas.getByText(/Already up to date/)).toBeVisible();
  },
};

// A Read that reported its file only raw draws the file, not the labelled details.
export const RawReadShowsTheFile: Story = {
  args: readWithRawOutput,
  play: async ({ canvas }) => {
    await settleLayout('phone');
    await expect(canvas.getByText(/second line/)).toBeVisible();
    await expect(canvas.getByText('hello.txt', { exact: true })).toBeVisible();
    await expect(
      canvas.queryByTestId('tool-call-details'),
    ).not.toBeInTheDocument();
  },
};

// An open failed call whose body is its content still says Failed in words, not by colour alone.
export const OpenFailedContentSaysFailed: Story = {
  args: failedRead,
  play: async ({ canvas }) => {
    await settleLayout('phone');
    await expect(canvas.getByText('Failed')).toBeVisible();
  },
};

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

const fieldId = 'call-field';

// An MCP call with no content blocks reads its arguments and result as labelled fields, not as JSON.
export const RawInputAndOutput: Story = {
  args: rawToolCall,
  play: async ({ canvas }) => {
    await settleLayout(layoutWidths.wide);
    const fields = canvas.getAllByTestId(fieldId);

    await expect(fields).toHaveLength(2);
    await expect(fields[0]).toHaveTextContent(/Issue.*1918/);
    await expect(fields[1]).toHaveTextContent(/Title.*Live detail/);
    await expect(
      canvas.queryByText(/^(Input|Output)$/),
    ).not.toBeInTheDocument();
    await expect(canvas.queryByText(/[{}]/)).not.toBeInTheDocument();
  },
};

// An open failed Argo Operation reads its error as prose beside its params; the row need not say Failed twice.
export const FailedOperationInWords: Story = {
  args: failedArgoOperation,
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const row = canvas.getByRole('button', { name: /Lease Simulator device/ });

    await expect(within(row).getByText('Argo')).toBeVisible();
    await expect(within(row).queryByText('Failed')).not.toBeInTheDocument();
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      /Failed.*none ended in time/,
    );
    await expect(canvas.getByText('Session')).toBeVisible();
    await expect(
      canvas.queryByText(/argo-e998|operation_run|"error"/),
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole('button', { name: 'Copy JSON' }),
    ).toBeInTheDocument();
  },
};

// A running Argo Operation still shows its server badge while its title shimmers.
export const RunningOperationShowsBadge: Story = {
  args: {
    row: {
      ...failedArgoOperation.row,
      status: 'in_progress',
      state: 'open',
      rawOutput: undefined,
    },
    initialOpen: false,
  },
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const row = canvas.getByRole('button', { name: /Lease Simulator device/ });

    await expect(within(row).getByText(/Argo/)).toBeVisible();
  },
};

// An opened failed detail row with no raw output still says Failed in words.
export const FailedOperationWithoutOutputSaysFailed: Story = {
  args: {
    row: { ...failedArgoOperation.row, rawOutput: undefined },
    initialOpen: true,
  },
  play: async ({ canvas }) => {
    await settleLayout('phone');
    await expect(canvas.getByRole('alert')).toHaveTextContent('Failed');
  },
};

// Folded, a failed call says Failed in words on its row.
export const FoldedFailureSaysFailed: Story = {
  args: { ...failedArgoOperation, initialOpen: false },
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const row = canvas.getByRole('button', { name: /Lease Simulator device/ });

    await expect(within(row).getByText('Failed')).toBeVisible();
  },
};

// A long identifier starts as its first characters and shows whole on request.
export const LongValueShowsWhole: Story = {
  args: leasedArgoOperation,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('phone');
    const { sessionId } = leasedArgoOperation.row.rawInput.params;

    // The value folds once its row has measured its width, which can come after the layout settles.
    await expect(
      await canvas.findByText(`${sessionId.slice(0, 8)}…`),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show all Session' }),
    );
    await waitFor(() => expect(canvas.getByText(sessionId)).toBeVisible());
    await expect(
      canvas.queryByRole('button', { name: 'Show all Session' }),
    ).not.toBeInTheDocument();
  },
};

// The details wrap inside the row: nothing scrolls or spills sideways.
export const DetailsWrap: Story = {
  args: failedArgoOperation,
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const details = canvas.getByTestId('tool-call-details');
    const box = details.getBoundingClientRect();

    await expect(box.right).toBeLessThanOrEqual(window.innerWidth);

    for (const text of [
      canvas.getByTestId('call-text'),
      ...canvas.getAllByTestId(fieldId),
    ]) {
      await expect(text.getBoundingClientRect().right).toBeLessThanOrEqual(
        box.right + 0.5,
      );
    }
  },
};
