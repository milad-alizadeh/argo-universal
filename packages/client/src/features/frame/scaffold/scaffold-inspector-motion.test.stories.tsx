import { reduceMotion } from '@repo/kit/mocks/reduced-motion';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, waitFor } from 'storybook/test';
import { userEvent as browserUser } from 'vitest/browser';
import {
  ancestorsOf,
  boxOf,
  intersection,
  isBackdropRoot,
  isInside,
  sampleMotion,
  shownBox,
} from './scaffold-inspector-motion.test.mocks';
import { WorkbenchScaffold } from './scaffold-workbench.mocks';

const meta = {
  title: 'Tests/Frame/Scaffold/InspectorMotion',
  component: WorkbenchScaffold,
  parameters: { screenPreview: true },
  // Beside the open Inspector the page is too narrow for the Workbench's gutter.
  beforeEach: (): Promise<void> => settleLayout(1856),
} satisfies Meta<typeof WorkbenchScaffold>;

export default meta;

type Story = StoryObj<typeof meta>;

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas'];

const workbenchId = 'desktop-workbench';

const showInspector = 'Show Inspector';

interface InspectorMotionParts {
  workbench: HTMLElement;
  glass: HTMLElement;
  content: HTMLElement;
}

function parts(canvas: Canvas): InspectorMotionParts {
  const glass = canvas.getByTestId('inspector-glass');

  return {
    workbench: canvas.getByTestId(workbenchId),
    glass,
    content: canvas.getByTestId('desktop-inspector-content'),
  };
}

/*
 * At every step of the motion: the Workbench shows nowhere over the glass, and the content shows only inside it. The
 * Workbench's shown box is its own box inside every ancestor that clips it, so the check holds however it is hidden.
 */
async function assertNothingOverTheGlass(
  canvas: Canvas,
  action: string,
): Promise<void> {
  const { workbench, glass, content } = parts(canvas);
  const frame = canvas.getByTestId('wide-frame');

  // Whatever hides the Workbench must not make an ancestor a backdrop root, which would flatten its glass.
  await expect(ancestorsOf(workbench).filter(isBackdropRoot)).toEqual([]);

  const button = canvas.getByRole('button', { name: action });
  const cardText = canvas.getByText('2 files');
  const fileText = canvas.getByText('Branch files');
  let frames = 0;

  const motion = await sampleMotion(
    () => button.click(),
    [
      ...new Set([
        workbench,
        glass,
        content,
        ...ancestorsOf(cardText),
        ...ancestorsOf(fileText),
      ]),
    ],
    async () => {
      frames += 1;
      const shown = shownBox(workbench);
      const over = shown && intersection(shown, boxOf(glass));

      // The Workbench is cut only where the glass's leading edge, or the window's, passes over it.
      if (shown && boxOf(workbench).right - shown.right > 1) {
        const edges = [boxOf(glass).left, boxOf(frame).right];
        await expect(
          Math.min(...edges.map((edge) => Math.abs(shown.right - edge))),
          `Workbench clipped away from the glass's edge at step ${frames}`,
        ).toBeLessThanOrEqual(1);
      }

      await expect(
        over,
        `Workbench over the glass at step ${frames}`,
      ).toBeUndefined();

      if (frames === 7 && boxOf(glass).right - boxOf(glass).left > 32) {
        await expect(
          Number(getComputedStyle(content).opacity),
          'Inspector content should be visible while its panel moves',
        ).toBeGreaterThan(0);
      }

      for (const text of [cardText, fileText]) {
        const hidden = ancestorsOf(text).some(
          (ancestor) => Number(getComputedStyle(ancestor).opacity) === 0,
        );

        if (hidden || getComputedStyle(text).visibility === 'hidden') continue;

        const range = document.createRange();
        range.selectNodeContents(text);
        const textBox = range.getBoundingClientRect();
        const panel = text === cardText ? workbench : glass;

        await expect(isInside(textBox, boxOf(panel))).toBe(true);
      }

      if (Number(getComputedStyle(content).opacity) > 0) {
        await expect(
          isInside(boxOf(content), boxOf(glass)),
          `Visible content outside the glass at step ${frames}`,
        ).toBe(true);
      }
    },
  );

  await expect(motion).toBeGreaterThan(0);
}

export const WorkbenchStaysOffTheGlassAsTheInspectorOpens: Story = {
  args: { inspectorOpen: false, initialWorkbenchIntent: 'shown' },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByTestId(workbenchId)).toBeVisible());
    await assertNothingOverTheGlass(canvas, showInspector);
  },
};

export const WorkbenchStaysOffTheGlassAsTheInspectorCloses: Story = {
  args: { inspectorOpen: true, initialWorkbenchIntent: 'auto' },
  beforeEach: (): Promise<void> => settleLayout(2560),
  play: async ({ canvas }) => {
    await assertNothingOverTheGlass(canvas, 'Hide Inspector');
  },
};

export const TheDockedWorkbenchStaysClearAsTheInspectorOpens: Story = {
  args: { inspectorOpen: false, initialWorkbenchIntent: 'shown' },
  beforeEach: (): Promise<void> => settleLayout(2560),
  play: async ({ canvas }) => {
    await assertNothingOverTheGlass(canvas, showInspector);
    await expect(canvas.getByTestId(workbenchId)).toBeVisible();
  },
};

export const TheWorkbenchOpensBesideTheInspector: Story = {
  args: { inspectorOpen: true, initialWorkbenchIntent: 'auto' },
  play: async ({ canvas }) => {
    await assertNothingOverTheGlass(canvas, 'Toggle Workbench');
  },
};

export const TheWorkbenchClosesBesideTheInspector: Story = {
  args: { inspectorOpen: true, initialWorkbenchIntent: 'shown' },
  beforeEach: (): Promise<void> => settleLayout(2560),
  play: async ({ canvas }) => {
    await assertNothingOverTheGlass(canvas, 'Toggle Workbench');
  },
};

export const WorkbenchStaysOffTheGlassAsTheExpandedInspectorOpensAndRestores: Story =
  {
    args: { inspectorOpen: true, initialWorkbenchIntent: 'shown' },
    beforeEach: (): Promise<void> => settleLayout(2560),
    play: async ({ canvas }) => {
      await assertNothingOverTheGlass(canvas, 'Expand Inspector');
      await assertNothingOverTheGlass(canvas, 'Restore Inspector');
    },
  };

// A resize moves the Inspector at once, and the Workbench's edge goes with it.
export const WorkbenchEdgeFollowsTheInspectorAcrossAResize: Story = {
  args: { inspectorOpen: true, initialWorkbenchIntent: 'auto' },
  beforeEach: (): Promise<void> => settleLayout(2560),
  play: async ({ canvas }) => {
    const { glass, workbench } = parts(canvas);
    const frame = canvas.getByTestId('wide-frame');
    await waitFor(() => expect(workbench).toBeVisible());
    const inset = boxOf(frame).right - boxOf(glass).right;
    const gap = boxOf(glass).left - boxOf(workbench).right;

    for (const width of [2700, 2560]) {
      await settleLayout(width);
      await waitFor(async () => {
        await expect(workbench).toBeVisible();
        await expect(boxOf(frame).right).toBeCloseTo(width, 0);
        await expect(boxOf(glass).right).toBeCloseTo(width - inset, 0);
        await expect(boxOf(workbench).right).toBeCloseTo(
          boxOf(glass).left - gap,
          0,
        );
      });
    }
  },
};

// The floating Workbench still passes a card press to its Inspector.
export const WorkbenchCardOpensTheInspector: Story = {
  args: { inspectorOpen: false, initialWorkbenchIntent: 'shown' },
  play: async ({ canvas }) => {
    const card = await canvas.findByRole('button', { name: 'Changes' });
    await browserUser.click(card);
    await waitFor(() =>
      expect(canvas.getByTestId('inspector-glass')).toBeVisible(),
    );
    await expect(
      canvas.getByRole('button', { name: 'Hide Inspector' }),
    ).toBeVisible();
  },
};

export const ReducedMotionAppliesThePanelLayoutImmediately: Story = {
  args: { inspectorOpen: false, initialWorkbenchIntent: 'shown' },
  beforeEach: async (): Promise<() => Promise<void>> => {
    await settleLayout(1856);

    return reduceMotion();
  },
  play: async ({ canvas }) => {
    const { glass, workbench } = parts(canvas);
    canvas.getByRole('button', { name: showInspector }).click();
    await waitFor(() => expect(glass).toBeVisible());
    await expect(workbench).not.toBeVisible();
    await expect(
      ancestorsOf(glass).flatMap((element) => element.getAnimations()),
    ).toEqual([]);
  },
};
