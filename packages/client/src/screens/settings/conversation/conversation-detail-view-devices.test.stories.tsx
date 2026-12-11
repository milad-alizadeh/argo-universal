import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { useState, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { expect, fireEvent, fn, within } from 'storybook/test';
import { expect as check, vi } from 'vitest';
import { ConversationDetailView } from './conversation-detail-view';
import {
  idleMeters,
  namedDevices,
  speakingMeters,
  testingMeters,
  unnamedDevices,
  usableVoice,
} from './conversation-detail-view-fixtures';
import {
  inReadingOrder,
  conversationDetailSpies,
} from './conversation-detail-view.mocks';

const meta = {
  title: 'Tests/Screens/Settings/Conversation/Devices',
  component: ConversationDetailView,
  parameters: { screenPreview: true },
  args: {
    voice: { status: 'loaded', settings: usableVoice },
    devices: namedDevices,
    adjustsGain: true,
    ...conversationDetailSpies(),
  },
  beforeEach: (): Promise<void> => settleLayout(layoutWidths.wide),
} satisfies Meta<typeof ConversationDetailView>;

export default meta;

type Story = StoryObj<typeof meta>;

// The choices a picker opened, which draw outside the canvas.
const opened = (canvasElement: HTMLElement): ReturnType<typeof within> =>
  within(canvasElement.ownerDocument.body);

const microphone = { name: /^Microphone/ };

const speaker = { name: /^Speaker/ };

const gainSlider = { name: 'Microphone gain' };

const systemDefault = 'System default';

const audioFooter =
  'The microphone and speaker are kept on this Device. A running Conversation changes at once.';

export const ShowsTheChosenMicrophoneAndTheSystemSpeaker: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', microphone)).toHaveTextContent(
      'USB Microphone',
    );
    await expect(canvas.getByRole('button', speaker)).toHaveTextContent(
      systemDefault,
    );
    await expect(canvas.queryByText(/names appear/i)).toBeNull();
  },
};

export const OffersTheSystemDefaultFirst: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', speaker));

    const options = await opened(canvasElement).findAllByRole('option');
    await expect(options).toHaveLength(3);
    await expect(options[0]).toHaveTextContent(systemDefault);
    await expect(options[1]).toHaveTextContent('MacBook Pro Speakers');
    await expect(options[2]).toHaveTextContent('AirPods Pro');
  },
};

export const ChoosesASpeaker: Story = {
  play: async ({ canvas, canvasElement, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', speaker));
    await opened(canvasElement).findAllByText('AirPods Pro');
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    await expect(args.onDevicesChange).toHaveBeenCalledWith({
      speaker: 'spk-headphones',
    });
  },
};

export const ChoosesTheSystemMicrophoneAgain: Story = {
  play: async ({ canvas, canvasElement, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', microphone));
    await opened(canvasElement).findAllByText('MacBook Pro Microphone');
    await userEvent.keyboard('{ArrowUp}{ArrowUp}{Enter}');
    await expect(args.onDevicesChange).toHaveBeenCalledWith({
      microphone: null,
    });
  },
};

export const SaysNamesAppearAfterTheFirstConversation: Story = {
  args: { devices: unnamedDevices, meters: idleMeters },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('button', { name: 'Play a test sound' }),
    ).toBeVisible();
    await expect(canvas.getByText(/names appear/i)).toBeVisible();
    await expect(canvas.getByRole('button', microphone)).toHaveTextContent(
      systemDefault,
    );
  },
};

export const LeavesDevicesOutWhereTheAppCannotHoldACall: Story = {
  args: { devices: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Cove')).toBeVisible();
    await expect(canvas.queryByRole('button', microphone)).toBeNull();
    await expect(canvas.queryByRole('button', speaker)).toBeNull();
  },
};

const lit = (glyph: HTMLElement | undefined): number | undefined =>
  glyph?.querySelectorAll('[data-testid="field-picker-meter-lit"]').length;

// Paper "Option D": a level glyph on each row, and a play button on the Speaker row alone.
export const ShowsEachDevicesLevel: Story = {
  args: { meters: speakingMeters },
  play: async ({ canvas }) => {
    const [microphoneGlyph, speakerGlyph] =
      canvas.getAllByTestId('field-picker-meter');

    await expect(lit(microphoneGlyph)).toBe(5);
    await expect(lit(speakerGlyph)).toBe(0);
    await expect(
      canvas.getAllByRole('button', { name: /test sound/ }),
    ).toHaveLength(1);
  },
};

export const PlaysTheTestSound: Story = {
  args: { meters: { ...idleMeters, onTest: fn() } },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Play a test sound' }),
    );
    await expect(args.meters?.onTest).toHaveBeenCalledOnce();
    await expect(args.onDevicesChange).not.toHaveBeenCalled();
  },
};

export const StopsTheTestSoundWhilePlaying: Story = {
  args: { meters: { ...testingMeters, onTest: fn() } },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Stop the test sound' }),
    );
    await expect(args.meters?.onTest).toHaveBeenCalledOnce();
  },
};

// Each device's level sits under its picker: gain under the Microphone, volume under the Speaker.
export const DesktopsShowTheMicrophoneAndSpeaker: Story = {
  args: { meters: idleMeters },
  play: async ({ canvas }) => {
    await expect(
      inReadingOrder(canvas, [
        'During a Conversation',
        'Microphone and speaker',
        'Microphone',
        gainSlider.name,
        'Speaker',
        'Volume',
        audioFooter,
      ]),
    ).toBe(true);
    await expect(canvas.queryByText('Devices')).toBeNull();
  },
};

// A phone, or the web App in a phone's browser, draws none of the Microphone and speaker section, footnote included.
export const PhonesShowNoMicrophoneAndSpeaker: Story = {
  args: { meters: idleMeters },
  beforeEach: (): Promise<void> => settleLayout(layoutWidths.phone),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText('End a silent Conversation after'),
    ).toBeVisible();
    await expect(canvas.queryByText('Microphone and speaker')).toBeNull();
    await expect(canvas.queryByText(audioFooter)).toBeNull();
    await expect(canvas.queryByRole('button', microphone)).toBeNull();
    await expect(canvas.queryByRole('button', speaker)).toBeNull();
    await expect(canvas.queryByText('Volume')).toBeNull();
    await expect(canvas.queryByText(gainSlider.name)).toBeNull();
    await expect(canvas.queryByTestId('field-picker-meter')).toBeNull();
  },
};

export const SavesTheLastGainAfterTheDragRests: Story = {
  args: { onConversationOptionsChange: fn() },
  play: async ({ canvas, args }) => {
    const slider = canvas.getByRole('slider', gainSlider);

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    try {
      await fireEvent.change(slider, { target: { value: '120' } });
      await fireEvent.change(slider, { target: { value: '130' } });
      vi.advanceTimersByTime(200);
      await fireEvent.change(slider, { target: { value: '140' } });
      vi.advanceTimersByTime(249);

      check(args.onConversationOptionsChange).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      check(args.onConversationOptionsChange).toHaveBeenCalledExactlyOnceWith({
        microphoneGain: 140,
      });
    } finally {
      vi.useRealTimers();
    }
  },
};

function ClosableConversation(
  props: React.ComponentProps<typeof ConversationDetailView>,
): ReactElement {
  const [shown, setShown] = useState(true);

  return (
    <>
      <button type="button" onClick={() => setShown(false)}>
        Close Conversation settings
      </button>
      {shown && <ConversationDetailView {...props} />}
    </>
  );
}

export const SavesTheLastGainWhenTheScreenCloses: Story = {
  args: { onConversationOptionsChange: fn() },
  render: (args) => <ClosableConversation {...args} />,
  play: async ({ canvas, args }) => {
    const slider = canvas.getByRole('slider', gainSlider);

    const close = canvas.getByRole('button', {
      name: 'Close Conversation settings',
    });

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    try {
      await fireEvent.change(slider, { target: { value: '145' } });
      check(args.onConversationOptionsChange).not.toHaveBeenCalled();

      flushSync(() => close.click());
      check(args.onConversationOptionsChange).toHaveBeenCalledExactlyOnceWith({
        microphoneGain: 145,
      });

      vi.advanceTimersByTime(500);
      check(args.onConversationOptionsChange).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  },
};

export const ClosingWithoutEditingSavesNothing: Story = {
  args: { onConversationOptionsChange: fn() },
  render: (args) => <ClosableConversation {...args} />,
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Close Conversation settings' }),
    );
    await expect(args.onConversationOptionsChange).not.toHaveBeenCalled();
  },
};
