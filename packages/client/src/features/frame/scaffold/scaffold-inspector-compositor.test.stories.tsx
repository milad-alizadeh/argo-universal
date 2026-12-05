import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, waitFor } from 'storybook/test';
import { playMotion } from './scaffold-inspector-compositor.test.mocks';
import { WorkbenchScaffold } from './scaffold-workbench.mocks';

/*
 * The Inspector's toggle beside the Workbench moves its panels on the compositor: the Feed, the Workbench and the
 * Inspector's content lay out once, at their final widths, and slide there, and nothing they hold remounts.
 */
const meta = {
  title: 'Tests/Frame/Scaffold/InspectorCompositor',
  component: WorkbenchScaffold,
  parameters: { screenPreview: true },
} satisfies Meta<typeof WorkbenchScaffold>;

export default meta;

type Story = StoryObj<typeof meta>;

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas'];

async function assertCompositedToggle(
  canvas: Canvas,
  action: string,
): Promise<void> {
  const card = canvas.getByText('2 files');
  const files = canvas.getByText('Branch files');
  const feed = canvas.getByText(/Feed content beneath/);

  const played = await playMotion(
    () => canvas.getByRole('button', { name: action }).click(),
    canvas.getByTestId('wide-frame'),
    {
      feed: canvas.getByTestId('workbench-feed'),
      workbench: canvas.getByTestId('desktop-workbench'),
      card,
      inspector: canvas.getByTestId('desktop-inspector'),
      inspectorContent: canvas.getByTestId('desktop-inspector-content'),
    },
  );

  await expect(played.laidOut, `${action} animates layout`).toEqual([]);

  for (const [name, count] of Object.entries(played.layouts))
    await expect(
      count,
      `${name} laid out per frame on ${action}`,
    ).toBe(1);

  // The same nodes, still in the page: nothing remounted.
  for (const node of [card, files, feed])
    await expect(node.isConnected, `${node.textContent} remounted`).toBe(true);
}

// Opens and closes the Inspector at `width`, then checks the Workbench is back.
function togglesAt(width: number): Story {
  return {
    args: { inspectorOpen: false, initialWorkbenchIntent: 'shown' },
    beforeEach: (): Promise<void> => settleLayout(width),
    play: async ({ canvas }) => {
      await waitFor(() =>
        expect(canvas.getByTestId('desktop-workbench')).toBeVisible(),
      );
      await assertCompositedToggle(canvas, 'Show Inspector');
      await assertCompositedToggle(canvas, 'Hide Inspector');
      await expect(canvas.getByText('2 files')).toBeVisible();
    },
  };
}

// Beside the open Inspector the page is too narrow for the gutter: the Inspector slides over the Workbench.
export const TheInspectorOpensOverTheWorkbenchOnTheCompositor: Story =
  togglesAt(1856);

export const TheDockedWorkbenchSlidesBesideTheInspectorOnTheCompositor: Story =
  togglesAt(2560);
