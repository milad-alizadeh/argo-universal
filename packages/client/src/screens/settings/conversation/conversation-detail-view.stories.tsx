import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { action } from 'storybook/actions';
import { within } from 'storybook/test';
import { ConversationDetailView } from './conversation-detail-view';
import {
  accountVoices,
  idleMeters,
  namedDevices,
  speakingMeters,
  testingMeters,
  unnamedDevices,
  unusableVoice,
  usableVoice,
} from './conversation-detail-view-fixtures';

const meta = {
  title: 'Screens/Settings/Conversation',
  component: ConversationDetailView,
  argTypes: {
    voice: { control: false },
    devices: { control: false },
    meters: { control: false },
    adjustsGain: { control: 'boolean' },
    saving: { control: 'boolean' },
    error: { control: 'text' },
  },
  parameters: { screenPreview: true },
  args: {
    voice: { status: 'loaded', settings: usableVoice },
    adjustsGain: true,
    devices: namedDevices,
    meters: idleMeters,
    onEnabledChange: action('turn Conversations on or off'),
    onProviderChange: action('choose the Conversation provider'),
    onVoiceChange: action('choose the voice'),
    onLanguageChange: action('choose the language spoken'),
    onPreviewVoice: action('play a voice'),
    onInstructionsChange: action('keep the instructions'),
    onConversationOptionsChange: action('change the call options'),
    onDevicesChange: action('choose the microphone or speaker'),
    onRetry: action('retry loading Conversation settings'),
  },
} satisfies Meta<typeof ConversationDetailView>;

export default meta;

type Story = StoryObj<typeof meta>;

type Canvas = Parameters<NonNullable<Story['play']>>[0];

// Opens the Voice row's popover, which draws outside the canvas.
async function openVoices({
  canvas,
  canvasElement,
  userEvent,
}: Canvas): Promise<ReturnType<typeof within>> {
  await userEvent.click(canvas.getByRole('link', { name: /^Voice/ }));
  const page = within(canvasElement.ownerDocument.body);
  await page.findByRole('searchbox', { name: 'Search voices' });

  return page;
}

// Paper "Option D", where the App holds the call: each device's level after its name, and the Speaker's test sound at the row's end.
export const UsableProvider: Story = {};

// The account's voices for English, a British one chosen, and instructions for every call.
export const AccountVoices: Story = {
  args: { voice: { status: 'loaded', settings: accountVoices } },
};

// The Conversation row's popover: the account's voices with their accents, and play where the account has a sample.
export const VoicePopover: Story = {
  args: { voice: { status: 'loaded', settings: accountVoices } },
  play: async (context) => {
    await openVoices(context);
  },
};

// A search narrows the popover by name, description and accent.
export const Searching: Story = {
  args: { voice: { status: 'loaded', settings: accountVoices } },
  play: async (context) => {
    const page = await openVoices(context);
    await context.userEvent.type(
      page.getByRole('searchbox', { name: 'Search voices' }),
      'british',
    );
  },
};

// Where this App carries no call's sound, it cannot change the microphone's gain or draw a call.
export const GainHidden: Story = {
  args: { adjustsGain: false },
};

export const UnusableProvider: Story = {
  args: { voice: { status: 'loaded', settings: unusableVoice } },
};

export const SwitchOff: Story = {
  args: {
    voice: { status: 'loaded', settings: { ...usableVoice, enabled: false } },
  },
};

export const Saving: Story = { args: { saving: true } };

export const Loading: Story = { args: { voice: { status: 'loading' } } };

export const LoadError: Story = { args: { voice: { status: 'error' } } };

export const Disconnected: Story = {
  args: { voice: { status: 'disconnected' } },
};

// Before the microphone was allowed once, the browser has not named its devices.
export const UnnamedDevices: Story = { args: { devices: unnamedDevices } };

export const ChangeError: Story = {
  args: { error: 'There is no voice nobody' },
};

export const MicrophoneMidSpeech: Story = {
  args: { devices: namedDevices, meters: speakingMeters },
};

export const TestSoundPlaying: Story = {
  args: { devices: namedDevices, meters: testingMeters },
};
