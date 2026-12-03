import { Text } from '@repo/kit/primitives/content/text';
import { RetainedPageVisibility } from '@repo/kit/use-shown-page';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { expect, fn, waitFor, within } from 'storybook/test';
import { useFeedEndClearance } from './composer-cover';
import { ConversationBackground } from './conversation-background';
import { Screen } from './screen/screen';
import { SessionLayout } from './session-layout';

const feedText = 'Read 2 files, edited 1 file';

const beamSelector = '[data-voice-beam]';

const meta = {
  title: 'Tests/Design System/Patterns/SessionLayout',
  component: SessionLayout,
  parameters: { screenPreview: true },
  args: {
    header: <Text>Session</Text>,
    feed: <Text>{feedText}</Text>,
    composer: <TextInput accessibilityLabel="Message" />,
    onDropFiles: fn(),
  },
} satisfies Meta<typeof SessionLayout>;

export default meta;

type Story = StoryObj<typeof meta>;

type Canvas = ReturnType<typeof within>;

type DragType = 'dragenter' | 'dragleave' | 'dragover' | 'drop';

const notes = new File(['# Notes'], 'notes.md', { type: 'text/markdown' });

const filesTransfer = (): DataTransfer => {
  const transfer = new DataTransfer();
  transfer.items.add(notes);

  return transfer;
};

const textTransfer = (): DataTransfer => {
  const transfer = new DataTransfer();
  transfer.setData('text/plain', feedText);

  return transfer;
};

const drag = (
  target: Element,
  type: DragType,
  transfer: DataTransfer = filesTransfer(),
): DragEvent => {
  const event = new DragEvent(type, {
    bubbles: true,
    cancelable: true,
    dataTransfer: transfer,
  });

  target.dispatchEvent(event);

  return event;
};

const dropLabel = /Drop files/;

// Draws the layout again on demand, with a new drop handler each time.
function RedrawingLayout(
  props: React.ComponentProps<typeof SessionLayout>,
): React.JSX.Element {
  const [redraws, setRedraws] = useState(0);

  return (
    <SessionLayout
      {...props}
      header={
        <Pressable
          accessibilityRole="button"
          onPress={() => setRedraws(redraws + 1)}
        >
          <Text>Redraw</Text>
        </Pressable>
      }
      composer={<Text>{`Redrawn ${redraws}`}</Text>}
      onDropFiles={(dropped) => props.onDropFiles?.(dropped)}
    />
  );
}

const zoneCleared = (canvas: Canvas): Promise<void> =>
  waitFor(() => expect(canvas.queryByText(dropLabel)).toBeNull());

// Files over the window show the zone; crossing into a child fires its enter before the parent's leave, so the zone stays until the files leave the window.
export const ZoneStaysUntilFilesLeaveTheWindow: Story = {
  play: async ({ canvas }) => {
    const feed = await canvas.findByText(feedText);
    const message = canvas.getByLabelText('Message');
    drag(feed, 'dragenter');
    await expect(await canvas.findByText(dropLabel)).toBeVisible();
    drag(message, 'dragenter');
    drag(feed, 'dragleave');
    await expect(canvas.getByText(dropLabel)).toBeVisible();
    drag(message, 'dragleave');
    await zoneCleared(canvas);
  },
};

export const OtherDragsLeaveItAlone: Story = {
  play: async ({ canvas }) => {
    const feed = await canvas.findByText(feedText);
    drag(feed, 'dragenter', textTransfer());
    const over = drag(feed, 'dragover', textTransfer());
    await expect(over.defaultPrevented).toBe(false);
    await expect(canvas.queryByText(dropLabel)).toBeNull();
  },
};

export const EscapeClearsTheZone: Story = {
  play: async ({ canvas, userEvent }) => {
    drag(await canvas.findByText(feedText), 'dragenter');
    await canvas.findByText(dropLabel);
    await userEvent.keyboard('{Escape}');
    await zoneCleared(canvas);
  },
};

// Files dropped anywhere on the pane, the Feed as well as the Composer, attach to the draft.
const dropOn = (target: (canvas: Canvas) => Promise<HTMLElement>): Story => ({
  play: async ({ canvas, args }) => {
    const element = await target(canvas);

    drag(element, 'dragenter');
    await canvas.findByText(dropLabel);
    await expect(drag(element, 'dragover').defaultPrevented).toBe(true);
    await expect(drag(element, 'drop').defaultPrevented).toBe(true);
    await expect(args.onDropFiles).toHaveBeenCalledWith({
      files: [notes],
      folders: 0,
    });
    await zoneCleared(canvas);
  },
});

export const DropOnTheFeedAttaches = dropOn((canvas) =>
  canvas.findByText(feedText),
);

export const DropOnTheComposerAttaches = dropOn((canvas) =>
  canvas.findByLabelText('Message'),
);

// The page draws again mid-drag, as a streaming Feed does, with a new drop handler: the zone stays, and the drop reaches the newest handler.
export const RedrawKeepsTheZone: Story = {
  render: (args) => <RedrawingLayout {...args} />,
  play: async ({ canvas, args, userEvent }) => {
    const feed = await canvas.findByText(feedText);

    drag(feed, 'dragenter');
    await canvas.findByText(dropLabel);
    await userEvent.click(canvas.getByRole('button', { name: 'Redraw' }));
    await expect(await canvas.findByText('Redrawn 1')).toBeVisible();
    await expect(canvas.getByText(dropLabel)).toBeVisible();
    drag(feed, 'drop');
    await expect(args.onDropFiles).toHaveBeenCalledWith({
      files: [notes],
      folders: 0,
    });
  },
};

// Without a draft to attach to, files neither show the zone nor drop.
export const NoDraftNoZone: Story = {
  args: { onDropFiles: undefined },
  play: async ({ canvas }) => {
    const feed = await canvas.findByText(feedText);
    drag(feed, 'dragenter');
    await expect(drag(feed, 'dragover').defaultPrevented).toBe(false);
    await expect(canvas.queryByText(dropLabel)).toBeNull();
  },
};

export const ConversationGlowSitsAtTheBottomOfTheSessionPane: Story = {
  args: {
    conversation: { level: () => 0.5 },
    feed: (
      <View className="flex-1 items-center justify-end pb-16">
        <Text>{feedText}</Text>
      </View>
    ),
  },
  play: async ({ canvas, canvasElement }) => {
    const feed = await canvas.findByText(feedText);
    const pane = canvas.getByTestId('session-layout');
    const composer = canvas.getByTestId('composer-column');
    const beam = canvasElement.querySelector<HTMLElement>(beamSelector);

    if (!beam) throw new Error('The Session needs its Conversation glow.');
    await expect(composer).not.toContainElement(beam);
    await waitFor(async () => {
      const glow = beam.getBoundingClientRect();
      const bounds = pane.getBoundingClientRect();

      await expect(glow.left).toBeCloseTo(bounds.left);
      await expect(glow.right).toBeCloseTo(bounds.right);
      await expect(
        beam.parentElement?.getBoundingClientRect().bottom,
      ).toBeCloseTo(bounds.bottom);
    });
    const { x, y, width, height } = feed.getBoundingClientRect();
    const pointerEvents = beam.style.pointerEvents;

    // Include the decorative layer in the hit test long enough to read paint order.
    beam.style.pointerEvents = 'auto';
    const layers = document.elementsFromPoint(x + width / 2, y + height / 2);

    beam.style.pointerEvents = pointerEvents;

    await expect(layers).toContain(beam);
    await expect(layers).toContain(feed);
    await expect(layers.indexOf(feed)).toBeLessThan(layers.indexOf(beam));
  },
};

function FramedConversation(
  props: React.ComponentProps<typeof SessionLayout>,
): React.JSX.Element {
  const [shown, setShown] = useState(true);

  return (
    <View testID="frame" className="relative min-h-0 flex-1 flex-row">
      <ConversationBackground active level={props.conversation?.level}>
        <Pressable accessibilityRole="button" onPress={() => setShown(false)}>
          <Text>Show another page</Text>
        </Pressable>
        <View className={shown ? 'flex-1' : 'hidden'}>
          <RetainedPageVisibility value={shown}>
            <SessionLayout {...props} />
          </RetainedPageVisibility>
        </View>
        {!shown && (
          <Screen>
            <Text>Settings</Text>
          </Screen>
        )}
      </ConversationBackground>
    </View>
  );
}

export const ConversationGlowStaysMountedAcrossScreens: Story = {
  args: { conversation: { level: () => 0.5 } },
  render: (args) => <FramedConversation {...args} />,
  play: async ({ canvas, userEvent }) => {
    const frame = canvas.getByTestId('frame');
    const pane = canvas.getByTestId('session-layout');

    const findBeam = (): HTMLElement | null =>
      frame.querySelector(beamSelector);

    await waitFor(async () => {
      const beam = findBeam();

      if (!beam) throw new Error('The Frame needs its Conversation glow.');

      await expect(pane).not.toContainElement(beam);
      await expect(beam.getBoundingClientRect().left).toBeCloseTo(
        frame.getBoundingClientRect().left,
      );
      await expect(beam.getBoundingClientRect().right).toBeCloseTo(
        frame.getBoundingClientRect().right,
      );
      await expect(
        beam.parentElement?.getBoundingClientRect().bottom,
      ).toBeCloseTo(frame.getBoundingClientRect().bottom);
    });

    const beam = findBeam();

    await userEvent.click(
      canvas.getByRole('button', { name: 'Show another page' }),
    );
    await expect(canvas.getByText('Settings')).toBeVisible();
    await expect(findBeam()).toBe(beam);
    await expect(frame.querySelectorAll(beamSelector)).toHaveLength(1);
  },
};

function FeedClearance(): React.JSX.Element {
  const { endSpace, floatingBottom } = useFeedEndClearance();

  return (
    <>
      <Text testID="feed-end-space">{endSpace}</Text>
      <Text testID="jump-offset">{floatingBottom}</Text>
    </>
  );
}

function SwitchableConversation(): React.JSX.Element {
  const [open, setOpen] = useState(false);

  return (
    <SessionLayout
      header={
        <Pressable accessibilityRole="button" onPress={() => setOpen(true)}>
          <Text>Start Conversation</Text>
        </Pressable>
      }
      conversation={open ? { level: () => 0.5 } : undefined}
      feed={<FeedClearance />}
      composer={<TextInput accessibilityLabel="Message" />}
    />
  );
}

export const ConversationKeepsTheNormalJumpGap: Story = {
  render: () => <SwitchableConversation />,
  play: async ({ canvas, userEvent }) => {
    const clearance = (): number =>
      Number(canvas.getByTestId('feed-end-space').textContent);

    const jump = (): number =>
      Number(canvas.getByTestId('jump-offset').textContent);

    const idleEndSpace = clearance();
    const idleJump = jump();

    await userEvent.click(
      canvas.getByRole('button', { name: 'Start Conversation' }),
    );
    await expect(jump()).toBe(idleJump);
    await expect(clearance()).toBeLessThanOrEqual(idleEndSpace);
  },
};
