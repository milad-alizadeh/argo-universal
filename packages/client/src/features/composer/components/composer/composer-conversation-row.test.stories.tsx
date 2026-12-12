import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { useState, type JSX, type ReactNode } from 'react';
import {
  KeyboardContext,
  useKeyboardContext,
} from 'react-native-keyboard-controller';
import { useSharedValue } from 'react-native-reanimated';
import { expect, fireEvent, waitFor } from 'storybook/test';
import { composerImage } from '../../../../../mocks/composer-attachments';
import { Composer, type ComposerProps } from './composer';
import { edgeConnectedComposer } from './composer-conversation-edge-fixtures';
import { conversationComposer } from './composer-conversation-fixtures';
import presentation, {
  AndroidConversationIdle,
  AndroidConversationMuted,
  AndroidConversationReady,
  IosConversationConnecting,
  IosConversationIdle,
  IosConversationMuted,
  IosConversationReady,
} from './composer-conversation.stories';
import { microphoneButtonId } from './composer-mute-buttons';
import { endButtonId } from './composer-primary-action';
import { ConversationComposerPreview } from './composer-surface';

// Drawn as the Composer's voice stories draw it, in the Session column, so the row has the width it has there.
const meta = {
  title: 'Tests/Composer/Conversation/Row',
  component: Composer,
  render: presentation.render,
  parameters: presentation.parameters,
  args: presentation.args,
  argTypes: presentation.argTypes,
} satisfies Meta<typeof Composer>;

export default meta;

type Story = StoryObj<typeof meta>;

const messageLabel = { name: 'Message' };

const conversationFieldId = 'conversation-message-field';

async function expectMatchingFieldControls(
  field: HTMLElement,
  send: HTMLElement,
  controls: HTMLElement[],
): Promise<void> {
  const { width, height } = send.getBoundingClientRect();

  await expect(field).toContainElement(send);

  for (const control of controls) {
    const box = control.getBoundingClientRect();
    await expect(box.width).toBe(width);
    await expect(box.height).toBe(height);
  }
}

async function expectCallControlsVisible(
  canvas: Parameters<NonNullable<Story['play']>>[0]['canvas'],
): Promise<void> {
  await waitFor(async () => {
    await expect(canvas.getByTestId(endButtonId)).toBeVisible();
    await expect(canvas.getByTestId(microphoneButtonId)).toBeVisible();
  });
}

const typingTransition: NonNullable<Story['play']> = async ({
  canvas,
  userEvent,
}) => {
  await settleLayout('phone');
  const field = canvas.getByTestId(conversationFieldId);
  const input = canvas.getByRole('textbox', messageLabel);
  const attach = canvas.getByRole('button', { name: 'Attach' });
  const mute = canvas.getByTestId(microphoneButtonId);
  const end = canvas.getByTestId(endButtonId);
  const width = field.getBoundingClientRect().width;

  await expect(field).toContainElement(attach);
  await expect(field).toContainElement(input);
  // The Agent and its model are chosen from the plus sheet, not from a control in the field.
  await expect(
    canvas.queryByRole('button', { name: 'Agent and model' }),
  ).not.toBeInTheDocument();
  await expect(field).not.toContainElement(mute);
  await expect(field).not.toContainElement(end);

  await userEvent.click(input);
  await expect(input).toHaveFocus();
  await expectCallControlsVisible(canvas);
  await expect(field.getBoundingClientRect().width).toBe(width);

  await userEvent.type(input, 'Y');
  await expectMatchingFieldControls(
    field,
    await canvas.findByRole('button', { name: 'Send' }),
    [attach],
  );
  await expect(mute).not.toBeInTheDocument();
  await expect(end).not.toBeInTheDocument();
  await expect(input).toHaveFocus();
  await waitFor(() =>
    expect(field.getBoundingClientRect().width).toBeGreaterThan(width),
  );

  await userEvent.clear(input);
  await expectCallControlsVisible(canvas);

  await userEvent.type(input, 'Send this');
  await userEvent.click(canvas.getByRole('button', { name: 'Send' }));
  await expectCallControlsVisible(canvas);
};

export const IosFieldWidensWhileTyping: Story = {
  ...IosConversationIdle,
  play: typingTransition,
};

export const AndroidFieldWidensWhileTyping: Story = {
  ...AndroidConversationIdle,
  play: typingTransition,
};

const boxOf = (element: HTMLElement): Pick<DOMRect, 'width' | 'height'> => {
  const { width, height } = element.getBoundingClientRect();

  return { width, height };
};

const startLabel = { name: 'Start Conversation' };

/*
 * With no call, the voice button is the field's own primary control, where Send comes once the person types: the
 * field keeps its size, so the Composer never jumps as typing starts.
 */
const typingKeepsTheField: NonNullable<Story['play']> = async ({
  canvas,
  userEvent,
}) => {
  await settleLayout('phone');
  const field = canvas.getByTestId(conversationFieldId);
  const input = canvas.getByRole('textbox', messageLabel);

  await expect(field).toContainElement(canvas.getByRole('button', startLabel));

  await userEvent.click(input);
  await expect(input).toHaveFocus();
  const box = boxOf(field);

  await userEvent.type(input, 'Y');
  await expect(field).toContainElement(
    await canvas.findByRole('button', { name: 'Send' }),
  );
  await expect(
    canvas.queryByRole('button', startLabel),
  ).not.toBeInTheDocument();
  await expect(boxOf(field)).toEqual(box);

  await userEvent.clear(input);
  await expect(field).toContainElement(
    await canvas.findByRole('button', startLabel),
  );
  await expect(boxOf(field)).toEqual(box);
};

export const IosTypingKeepsTheField: Story = {
  ...IosConversationReady,
  play: typingKeepsTheField,
};

export const AndroidTypingKeepsTheField: Story = {
  ...AndroidConversationReady,
  play: typingKeepsTheField,
};

// Connecting shows in the field from the press; once connected the microphone takes the spinner's place.
export const IosConnectingShowsInTheField: Story = {
  ...IosConversationConnecting,
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const field = canvas.getByTestId(conversationFieldId);

    await expect(field).toContainElement(
      canvas.getByRole('progressbar', { name: 'Connecting' }),
    );
    await expect(canvas.getByTestId(endButtonId)).toBeVisible();
    await expect(
      canvas.queryByTestId(microphoneButtonId),
    ).not.toBeInTheDocument();
  },
};

export const IosConnectedHasNoSpinner: Story = {
  ...IosConversationIdle,
  play: async ({ canvas }) => {
    await settleLayout('phone');
    await expectCallControlsVisible(canvas);
    await expect(
      canvas.queryByRole('progressbar', { name: 'Connecting' }),
    ).not.toBeInTheDocument();
  },
};

const mutedButton: NonNullable<Story['play']> = async ({ canvas }) => {
  await settleLayout('phone');
  await expect(
    canvas.getByRole('button', { name: 'Unmute microphone' }),
  ).toBeVisible();
  await expect(canvas.getByTestId(endButtonId)).toBeVisible();
};

export const IosMutedCallControls: Story = {
  ...IosConversationMuted,
  play: mutedButton,
};

export const AndroidMutedCallControls: Story = {
  ...AndroidConversationMuted,
  play: mutedButton,
};

// The right controls stay together on narrow browsers.
export const CompactWebCaptionAndCallControlsStayTogether: Story = {
  args: edgeConnectedComposer,
  play: async ({ canvas }) => {
    await settleLayout('phone');
    await waitFor(async () => {
      const caption = canvas.getByLabelText('2:43');

      const boxes = [
        caption,
        canvas.getByTestId(microphoneButtonId),
        canvas.getByTestId(endButtonId),
      ].map((element) => element.getBoundingClientRect());

      await expect(Math.max(...boxes.map(({ top }) => top))).toBeLessThan(
        Math.min(...boxes.map(({ bottom }) => bottom)),
      );
    });
  },
};

function StartableConversation({
  platform,
  props,
}: {
  platform: 'ios' | 'android';
  props: ComposerProps;
}): JSX.Element {
  const [active, setActive] = useState(false);
  const current = conversationComposer.conversation;

  return (
    <ConversationComposerPreview value={platform}>
      {presentation.render({
        ...props,
        conversation: active
          ? { ...current, onEnd: (): void => setActive(false) }
          : { kind: 'start', onStart: (): void => setActive(true) },
      })}
    </ConversationComposerPreview>
  );
}

const keepsEditorAcrossStartAndEnd: NonNullable<Story['play']> = async ({
  canvas,
  userEvent,
}) => {
  await settleLayout('phone');
  const editor = canvas.getByRole('textbox', messageLabel);
  const field = canvas.getByTestId(conversationFieldId);
  const top = field.getBoundingClientRect().top;
  const start = canvas.getByRole('button', startLabel);

  // The voice button starts in the field; the call's End and microphone come out of it, beside the field.
  await expect(field).toContainElement(start);
  await userEvent.click(start);
  await expect(canvas.getByRole('textbox', messageLabel)).toBe(editor);
  await expect(canvas.getByTestId(conversationFieldId)).toBe(field);
  await expect(field.getBoundingClientRect().top).toBe(top);
  await expectCallControlsVisible(canvas);
  await expect(field).not.toContainElement(canvas.getByTestId(endButtonId));
  await expect(field).not.toContainElement(
    canvas.getByTestId(microphoneButtonId),
  );
  await userEvent.click(canvas.getByRole('button', { name: 'End' }));
  await expect(canvas.getByRole('textbox', messageLabel)).toBe(editor);
  await expect(canvas.getByTestId(conversationFieldId)).toBe(field);
  await expect(await canvas.findByRole('button', startLabel)).toBeVisible();
};

export const IosKeepsTheEditorAcrossStartAndEnd: Story = {
  args: conversationComposer,
  render: (props) => <StartableConversation platform="ios" props={props} />,
  play: keepsEditorAcrossStartAndEnd,
};

export const AndroidKeepsTheEditorAcrossStartAndEnd: Story = {
  args: conversationComposer,
  render: (props) => <StartableConversation platform="android" props={props} />,
  play: keepsEditorAcrossStartAndEnd,
};

const missingRender = 'The phone Conversation story needs a render function.';

const toggleKeyboard = { name: 'Toggle keyboard progress' };

function WithKeyboardProgress({
  children,
}: {
  children: ReactNode;
}): JSX.Element {
  const keyboard = useKeyboardContext();
  const progress = useSharedValue(0);

  return (
    <KeyboardContext
      value={{ ...keyboard, reanimated: { ...keyboard.reanimated, progress } }}
    >
      <button type="button" onClick={() => progress.set((value) => 1 - value)}>
        Toggle keyboard progress
      </button>
      {children}
    </KeyboardContext>
  );
}

function keyboardKeepsTheEditor(phone: Story): Story {
  const render = phone.render;

  if (!render) throw new Error(missingRender);

  const draftText = 'Keep this draft';

  return {
    ...phone,
    args: { ...phone.args, draft: { text: draftText, attachments: [] } },
    render: (args, context) => (
      <WithKeyboardProgress>{render(args, context)}</WithKeyboardProgress>
    ),
    play: async ({ canvas, userEvent }) => {
      await settleLayout('phone');

      const editor = canvas.getByRole('textbox', messageLabel);
      const attach = canvas.getByRole('button', { name: 'Attach' });

      const toggle = canvas.getByRole('button', toggleKeyboard);

      await userEvent.click(editor);
      await expect(editor).toHaveFocus();

      const controlsBelowEditor = (): boolean =>
        attach.getBoundingClientRect().top >=
        editor.getBoundingClientRect().bottom;

      await waitFor(() => expect(controlsBelowEditor()).toBe(false));
      await fireEvent.click(toggle);
      await waitFor(() => expect(controlsBelowEditor()).toBe(true));
      await expect(editor).toHaveFocus();
      await expect(canvas.getByRole('textbox', messageLabel)).toBe(editor);
      await expect(editor.textContent).toBe(draftText);

      await fireEvent.click(toggle);
      await waitFor(() => expect(controlsBelowEditor()).toBe(false));
      await expect(canvas.getByRole('textbox', messageLabel)).toBe(editor);
      await expect(editor).toHaveFocus();
      await expect(editor.textContent).toBe(draftText);
    },
  };
}

const manyLines = Array.from(
  { length: 30 },
  (_, line) => `Line ${line + 1} of a long draft`,
).join('\n');

// The point a person taps at the middle of a control lands on it: nothing scrolled it out of view.
const reachable = (control: HTMLElement): boolean => {
  const box = control.getBoundingClientRect();

  const hit = document.elementFromPoint(
    box.left + box.width / 2,
    box.top + box.height / 2,
  );

  return hit !== null && control.contains(hit);
};

/*
 * A long draft scrolls above the controls' row: with the keyboard open, an attachment and more lines than fit, the
 * attach button still stays in view at the foot of the field.
 */
function longDraftKeepsTheControls(phone: Story): Story {
  const render = phone.render;

  if (!render) throw new Error(missingRender);

  return {
    ...phone,
    args: {
      ...phone.args,
      draft: { text: manyLines, attachments: [composerImage] },
    },
    render: (args, context) => (
      <WithKeyboardProgress>{render(args, context)}</WithKeyboardProgress>
    ),
    play: async ({ canvas, userEvent }) => {
      await settleLayout('phone');
      const editor = canvas.getByRole('textbox', messageLabel);
      const attach = canvas.getByRole('button', { name: 'Attach' });

      await userEvent.click(editor);
      await fireEvent.click(canvas.getByRole('button', toggleKeyboard));
      await settleLayout('phone');

      await waitFor(() => expect(reachable(attach)).toBe(true));
    },
  };
}

export const IosLongDraftKeepsTheControls =
  longDraftKeepsTheControls(IosConversationReady);

// With no call the keyboard opens the controls' row below the text; a call holds one row (`callHoldsOneRow`).
export const IosKeyboardKeepsTheEditor =
  keyboardKeepsTheEditor(IosConversationReady);

export const AndroidKeyboardKeepsTheEditor = keyboardKeepsTheEditor(
  AndroidConversationReady,
);

// A call open here holds the Composer's size: the keyboard opening neither widens nor grows the field.
function callKeepsItsSize(phone: Story): Story {
  const render = phone.render;

  if (!render) throw new Error(missingRender);

  return {
    ...phone,
    render: (args, context) => (
      <WithKeyboardProgress>{render(args, context)}</WithKeyboardProgress>
    ),
    play: async ({ canvas, userEvent }) => {
      await settleLayout('phone');
      const field = canvas.getByTestId(conversationFieldId);
      await userEvent.click(canvas.getByRole('textbox', messageLabel));
      const before = boxOf(field);

      await fireEvent.click(canvas.getByRole('button', toggleKeyboard));

      await settleLayout('phone');
      await expect(boxOf(field)).toEqual(before);
    },
  };
}

export const IosCallKeepsItsSizeWithKeyboard =
  callKeepsItsSize(IosConversationIdle);

export const AndroidCallKeepsItsSizeWithKeyboard = callKeepsItsSize(
  AndroidConversationIdle,
);

const longDraft =
  'Write enough here that it would wrap onto a second and a third line in a field this narrow';

/*
 * While a call is open here the field holds one row: tapping in, the keyboard opening, typing past the field's
 * width and deleting back to nothing never make it taller, and an empty draft brings back the resting row exactly.
 */
function callHoldsOneRow(phone: Story): Story {
  const render = phone.render;

  if (!render) throw new Error(missingRender);

  return {
    ...phone,
    render: (args, context) => (
      <WithKeyboardProgress>{render(args, context)}</WithKeyboardProgress>
    ),
    play: async ({ canvas, userEvent }) => {
      await settleLayout('phone');
      const field = canvas.getByTestId(conversationFieldId);
      const input = canvas.getByRole('textbox', messageLabel);
      const attach = canvas.getByRole('button', { name: 'Attach' });
      const rest = boxOf(field);
      const end = boxOf(canvas.getByTestId(endButtonId));

      await userEvent.click(input);
      await fireEvent.click(canvas.getByRole('button', toggleKeyboard));
      await settleLayout('phone');
      await expect(boxOf(field)).toEqual(rest);

      await userEvent.type(input, longDraft);
      await settleLayout('phone');
      await expect(field.getBoundingClientRect().height).toBe(rest.height);
      await expect(attach.getBoundingClientRect().top).toBeLessThan(
        input.getBoundingClientRect().bottom,
      );

      await userEvent.clear(input);
      await expectCallControlsVisible(canvas);
      await waitFor(async () => {
        await expect(boxOf(field)).toEqual(rest);
        await expect(boxOf(canvas.getByTestId(endButtonId))).toEqual(end);
      });
    },
  };
}

export const IosCallHoldsOneRow = callHoldsOneRow(IosConversationIdle);

export const AndroidCallHoldsOneRow = callHoldsOneRow(AndroidConversationIdle);
