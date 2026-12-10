import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, spyOn, waitFor, within } from 'storybook/test';
import { settleOverlays } from '#mocks/settle-overlays';
import { layoutWidths, settleLayout } from '#mocks/story-layout';
import {
  flowchartDiagram,
  streamingDiagram,
  unsupportedDiagram,
} from './diagram-fixtures';
import { Diagram } from './index';

const meta = {
  title: 'Tests/Design System/Primitives/Content/Diagram',
  component: Diagram,
  args: flowchartDiagram,
} satisfies Meta<typeof Diagram>;

export default meta;

type Story = StoryObj<typeof meta>;

type Play = NonNullable<Story['play']>;

type Canvas = Parameters<Play>[0]['canvas'];

type UserEvent = Parameters<Play>[0]['userEvent'];

const drawingLabel = 'Flowchart: Request flow';

const diagramTitle = 'Request flow';

const sourceHeader = /flowchart TD/;

const page = (): ReturnType<typeof within> => within(document.body);

const drawing = (canvas: Canvas): Promise<HTMLElement> =>
  canvas.findByRole('button', { name: drawingLabel });

async function openViewer(
  canvas: Canvas,
  userEvent: UserEvent,
): Promise<HTMLElement> {
  await userEvent.click(await drawing(canvas));
  const viewer = await page().findByRole('dialog');
  await settleOverlays();

  return viewer;
}

const drawnWidth = (): number =>
  page().getByTestId('diagram-viewer-drawing').getBoundingClientRect().width;

async function fittedWidth(): Promise<number> {
  await waitFor(() => expect(drawnWidth()).toBeGreaterThan(0));

  return drawnWidth();
}

function wheel(deltaY: number, init?: WheelEventInit): void {
  page()
    .getByRole('application')
    .dispatchEvent(
      new WheelEvent('wheel', {
        deltaY,
        bubbles: true,
        cancelable: true,
        ...init,
      }),
    );
}

function zoomIn(): void {
  wheel(-200);
}

interface WidthStories {
  Phone: Story;
  Wide: Story;
}

const at = (width: number, play: Play): Story => ({
  play: async (context) => {
    await settleLayout(width);
    await play(context);
  },
});

// The viewer fills the window, so opening and closing it run at a phone and a wide window.
function atEachWidth(play: Play): WidthStories {
  return {
    Phone: at(layoutWidths.phone, play),
    Wide: at(layoutWidths.wide, play),
  };
}

export const DrawsWithItsTitle: Story = {
  play: async ({ canvas }) => {
    await expect(await drawing(canvas)).toBeVisible();
    await expect(canvas.getByText(diagramTitle)).toBeVisible();
    await expect(canvas.queryByText(sourceHeader)).not.toBeInTheDocument();
  },
};

export const ShowsCode = at(
  layoutWidths.wide,
  async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Show code' }),
    );

    await expect(canvas.getByText(sourceHeader)).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: drawingLabel }),
    ).not.toBeInTheDocument();
  },
);

export const ShowsDiagramAgain = at(
  layoutWidths.wide,
  async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Show code' }),
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Show diagram' }));

    await expect(await drawing(canvas)).toBeVisible();
  },
);

export const CopiesTheSource = at(
  layoutWidths.wide,
  async ({ canvas, userEvent }) => {
    const clipboard = spyOn(
      navigator.clipboard,
      'writeText',
    ).mockResolvedValue();

    try {
      await userEvent.click(canvas.getByRole('button', { name: 'Copy code' }));

      await waitFor(() =>
        expect(clipboard).toHaveBeenCalledWith(flowchartDiagram.source),
      );
    } finally {
      clipboard.mockRestore();
    }
  },
);

const opensFullScreen = atEachWidth(async ({ canvas, userEvent }) => {
  const viewer = await openViewer(canvas, userEvent);

  await expect(within(viewer).getByText(diagramTitle)).toBeVisible();
});

export const OpensFullScreenPhone = opensFullScreen.Phone;

export const OpensFullScreenWide = opensFullScreen.Wide;

const closesFullScreen = atEachWidth(async ({ canvas, userEvent }) => {
  const viewer = await openViewer(canvas, userEvent);

  await userEvent.click(within(viewer).getByRole('button', { name: 'Close' }));

  await waitFor(() =>
    expect(page().queryByRole('dialog')).not.toBeInTheDocument(),
  );
});

export const ClosesFullScreenPhone = closesFullScreen.Phone;

export const ClosesFullScreenWide = closesFullScreen.Wide;

export const ZoomsWithTheWheel = at(
  layoutWidths.wide,
  async ({ canvas, userEvent }) => {
    await openViewer(canvas, userEvent);
    const fitted = await fittedWidth();

    zoomIn();

    await waitFor(() => expect(drawnWidth()).toBeGreaterThan(fitted));
  },
);

async function fitToScreen(
  userEvent: UserEvent,
  fitted: number,
): Promise<void> {
  await userEvent.click(page().getByRole('button', { name: 'Fit to screen' }));
  await waitFor(() => expect(drawnWidth()).toBeCloseTo(fitted));
}

export const AccumulatesRapidWheelZoom = at(
  layoutWidths.wide,
  async ({ canvas, userEvent }) => {
    await openViewer(canvas, userEvent);
    const fitted = await fittedWidth();

    wheel(-200);
    await waitFor(() => expect(drawnWidth()).toBeGreaterThan(fitted));
    const singleStep = drawnWidth();

    await fitToScreen(userEvent, fitted);

    for (let i = 0; i < 10; i++) wheel(-20);

    await waitFor(() => expect(drawnWidth()).toBeCloseTo(singleStep, 0));
  },
);

export const ZoomsInWithTouchpadPinch = at(
  layoutWidths.wide,
  async ({ canvas, userEvent }) => {
    await openViewer(canvas, userEvent);
    const fitted = await fittedWidth();

    for (let i = 0; i < 30; i++) wheel(-2, { ctrlKey: true });

    await waitFor(() => expect(drawnWidth() / fitted).toBeGreaterThan(1.5));
  },
);

export const CtrlWheelNotchZoomsAsAMouseDoes = at(
  layoutWidths.wide,
  async ({ canvas, userEvent }) => {
    await openViewer(canvas, userEvent);
    const fitted = await fittedWidth();

    wheel(-100, { ctrlKey: true });

    await waitFor(() =>
      expect(drawnWidth() / fitted).toBeCloseTo(Math.exp(0.2), 2),
    );
  },
);

export const ZoomsOutWithTouchpadPinch = at(
  layoutWidths.wide,
  async ({ canvas, userEvent }) => {
    await openViewer(canvas, userEvent);
    const fitted = await fittedWidth();

    for (let i = 0; i < 30; i++) wheel(-2, { ctrlKey: true });
    await waitFor(() => expect(drawnWidth()).toBeGreaterThan(fitted));

    for (let i = 0; i < 30; i++) wheel(2, { ctrlKey: true });

    await waitFor(() => expect(drawnWidth()).toBeCloseTo(fitted, 0));
  },
);

export const FitsAgain = at(
  layoutWidths.wide,
  async ({ canvas, userEvent }) => {
    await openViewer(canvas, userEvent);
    const fitted = await fittedWidth();
    zoomIn();
    await waitFor(() => expect(drawnWidth()).toBeGreaterThan(fitted));

    await fitToScreen(userEvent, fitted);
  },
);

export const StreamsAsAPlaceholder: Story = {
  args: streamingDiagram,
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText('Drawing diagram')).toBeInTheDocument();
    await expect(canvas.getByText(diagramTitle)).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: 'Show code' }),
    ).not.toBeInTheDocument();
  },
};

export const ShowsCodeWhenItCannotDraw: Story = {
  args: unsupportedDiagram,
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/draw this diagram/)).toBeVisible();
    await expect(canvas.getByText(/gantt/)).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: 'Show diagram' }),
    ).not.toBeInTheDocument();
  },
};
