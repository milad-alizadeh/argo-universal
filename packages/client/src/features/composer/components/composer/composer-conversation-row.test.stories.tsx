import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { useState, type JSX } from 'react';
import { expect, waitFor } from 'storybook/test';
import { Composer, type ComposerProps } from './composer';
import { edgeConnectedComposer } from './composer-conversation-edge-fixtures';
import { conversationComposer } from './composer-conversation-fixtures';
import presentation, {
  AndroidConversationIdle,
  AndroidConversationMuted,
  IosConversationIdle,
  IosConversationMuted,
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
  const agent = canvas.getByRole('button', { name: 'Agent and model' });
  const mute = canvas.getByTestId(microphoneButtonId);
  const end = canvas.getByTestId(endButtonId);
  const width = field.getBoundingClientRect().width;

  await expect(field).toContainElement(attach);
  await expect(field).toContainElement(input);
  await expect(field).toContainElement(agent);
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
    [attach, agent],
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

  await userEvent.click(
    canvas.getByRole('button', { name: 'Start Conversation' }),
  );
  await expect(canvas.getByRole('textbox', messageLabel)).toBe(editor);
  await expect(canvas.getByTestId(conversationFieldId)).toBe(field);
  await expect(field.getBoundingClientRect().top).toBe(top);
  await userEvent.click(canvas.getByRole('button', { name: 'End' }));
  await expect(canvas.getByRole('textbox', messageLabel)).toBe(editor);
  await expect(canvas.getByTestId(conversationFieldId)).toBe(field);
  await expect(
    await canvas.findByRole('button', { name: 'Start Conversation' }),
  ).toBeVisible();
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
