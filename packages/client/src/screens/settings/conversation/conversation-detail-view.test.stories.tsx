import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import { SectionModalPage } from '@repo/kit/primitives/scaffolds/section-modal';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { View } from 'react-native';
import { expect, fn, waitFor, within } from 'storybook/test';
import { userEvent as browserUser } from 'vitest/browser';
import { ConversationDetailView } from './conversation-detail-view';
import {
  accountVoices,
  grokVoice,
  longVoiceCatalog,
  stableVoice,
  unusableVoice,
  usableVoice,
} from './conversation-detail-view-fixtures';
import {
  inReadingOrder,
  conversationDetailSpies,
  openModalVoicePicker,
} from './conversation-detail-view.mocks';

const meta = {
  title: 'Tests/Screens/Settings/Conversation',
  component: ConversationDetailView,
  parameters: { screenPreview: true },
  args: {
    voice: { status: 'loaded', settings: usableVoice },
    adjustsGain: true,
    ...conversationDetailSpies(),
  },
  beforeEach: (): Promise<void> => settleLayout(layoutWidths.wide),
} satisfies Meta<typeof ConversationDetailView>;

export default meta;

type Story = StoryObj<typeof meta>;

type Context = Parameters<NonNullable<Story['play']>>[0];

const conversations = { name: 'Conversations' };

const withAccountVoices = {
  voice: { status: 'loaded', settings: accountVoices },
} as const;

// The choices a picker opened, which draw outside the canvas.
const opened = (canvasElement: HTMLElement): ReturnType<typeof within> =>
  within(canvasElement.ownerDocument.body);

// Opens the Voice row's popover and waits for it to finish appearing.
async function openVoices({
  canvas,
  canvasElement,
  userEvent,
}: Context): Promise<ReturnType<typeof within>> {
  await userEvent.click(canvas.getByRole('link', { name: /^Voice/ }));
  const page = opened(canvasElement);
  await waitFor(() =>
    expect(
      page.getByRole('searchbox', { name: 'Search voices' }),
    ).toBeVisible(),
  );

  return page;
}

export const UsableProviderShowsItsChoicesAndNoReason: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('switch', conversations)).toBeChecked();
    await expect(canvas.getByText(/GPT-Live/)).toBeVisible();
    await expect(canvas.getByText('Cove')).toBeVisible();
    await expect(canvas.queryByText(/signed in/)).toBeNull();
    await expect(canvas.queryByText(/What the voice reads out/)).toBeNull();
  },
};

export const UnusableProviderSaysWhy: Story = {
  args: { voice: { status: 'loaded', settings: unusableVoice } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/signed in/)).toBeVisible();
    await expect(canvas.getByRole('link', { name: /^Voice/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  },
};

export const SwitchOffTurnsOnAgain: Story = {
  args: {
    voice: { status: 'loaded', settings: { ...usableVoice, enabled: false } },
  },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByRole('switch', conversations)).not.toBeChecked();
    await userEvent.click(canvas.getByRole('switch', conversations));
    await expect(args.onEnabledChange).toHaveBeenCalledWith(true);
  },
};

export const TurnsConversationsOff: Story = {
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('switch', conversations));
    await expect(args.onEnabledChange).toHaveBeenCalledWith(false);
  },
};

export const LabelsAnExperimentalProvider: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: /^Conversation provider/ }),
    );
    await expect(
      await opened(canvasElement).findAllByText(/GPT-Live.*experimental/i),
    ).toHaveLength(2);
  },
};

export const LeavesAStableProviderUnlabelled: Story = {
  args: { voice: { status: 'loaded', settings: stableVoice } },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: /^Conversation provider/ }),
    );
    await expect(
      await opened(canvasElement).findAllByText('GPT-Live'),
    ).toHaveLength(2);
    await expect(opened(canvasElement).queryByText(/experimental/i)).toBeNull();
  },
};

export const ChoosesAVoiceFromThePopover: Story = {
  play: async (context) => {
    const page = await openVoices(context);
    await context.userEvent.click(page.getByRole('button', { name: 'Marin' }));
    await expect(context.args.onVoiceChange).toHaveBeenCalledWith('marin');
    await expect(context.args.onProviderChange).not.toHaveBeenCalled();
  },
};

if (longVoiceCatalog.voices.at(-1)?.id !== 'selva') {
  throw new Error('Recorded catalog needs Selva as the last voice');
}

function rowFitsInPopover(
  row: HTMLElement | null,
  popover: HTMLElement,
): boolean {
  if (!row) return false;

  const rowBounds = row.getBoundingClientRect();
  const popoverBounds = popover.getBoundingClientRect();

  return (
    rowBounds.top >= popoverBounds.top &&
    rowBounds.bottom <= popoverBounds.bottom
  );
}

export const ScrollsToTheLastVoice: Story = {
  args: { voice: { status: 'loaded', settings: longVoiceCatalog } },
  render: (args) => (
    <SectionModalPage
      modal={{ label: 'Settings', list: null, onClose: fn() }}
      renderPage={(page) => <View className="flex-1">{page}</View>}
    >
      <ConversationDetailView {...args} />
    </SectionModalPage>
  ),
  play: async ({ args, canvasElement, userEvent }) => {
    const page = opened(canvasElement);
    const popover = await openModalVoicePicker(page, userEvent);
    const voices = within(popover);
    const lastVoice = { name: 'Selva' };
    await settleOverlays();

    await expect(
      rowFitsInPopover(voices.queryByRole('button', lastVoice), popover),
    ).toBe(false);
    await browserUser.wheel(popover, { direction: 'down', times: 40 });
    await waitFor(() =>
      expect(
        rowFitsInPopover(voices.queryByRole('button', lastVoice), popover),
      ).toBe(true),
    );
    await userEvent.click(voices.getByRole('button', lastVoice));
    await expect(args.onVoiceChange).toHaveBeenCalledWith('selva');
  },
};

export const ListsTheAccountsVoicesWithTheirAccents: Story = {
  args: withAccountVoices,
  play: async (context) => {
    const page = await openVoices(context);
    await expect(page.getByText('GPT-Live voices')).toBeVisible();
    await expect(page.getByText('Bright and quick · British')).toBeVisible();
    await expect(page.queryByText('New custom voice…')).toBeNull();
  },
};

export const SearchesNamesDescriptionsAndAccents: Story = {
  args: withAccountVoices,
  play: async (context) => {
    const page = await openVoices(context);
    await context.userEvent.type(
      page.getByRole('searchbox', { name: 'Search voices' }),
      'irish',
    );
    await expect(page.getByText('Maple')).toBeVisible();
    await expect(page.queryByText('Juniper')).toBeNull();
  },
};

// Play only where the account has a sample of the voice.
export const PlaysAVoicesSampleWithoutChoosingIt: Story = {
  args: withAccountVoices,
  play: async (context) => {
    const page = await openVoices(context);
    await expect(page.queryByRole('button', { name: 'Play Maple' })).toBeNull();
    await context.userEvent.click(
      page.getByRole('button', { name: 'Play Juniper' }),
    );
    await expect(context.args.onPreviewVoice).toHaveBeenCalledWith(
      'https://cdn.example.com/voices/juniper.wav',
    );
    await expect(context.args.onVoiceChange).not.toHaveBeenCalled();
  },
};

export const OffersAutoDetectFirstAmongTheLanguages: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Language/ }));

    const options = await opened(canvasElement).findAllByRole('option');
    await expect(options[0]).toHaveTextContent('Auto-detect');
    await expect(options.length).toBeGreaterThan(70);
  },
};

export const ChoosesTheLanguageSpoken: Story = {
  play: async ({ canvas, canvasElement, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Language/ }));
    await opened(canvasElement).findAllByRole('option');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(args.onLanguageChange).toHaveBeenCalledTimes(1);
    await expect(args.onLanguageChange).not.toHaveBeenCalledWith('auto');
  },
};

export const KeepsTheInstructionsWhenLeft: Story = {
  play: async ({ canvas, args, userEvent }) => {
    const field = canvas.getByRole('textbox', {
      name: /Instructions for every Conversation/,
    });

    await userEvent.type(field, 'Call me Sam.');
    await expect(args.onInstructionsChange).not.toHaveBeenCalled();
    await userEvent.tab();
    await expect(args.onInstructionsChange).toHaveBeenCalledWith(
      'Call me Sam.',
    );
  },
};

const gain = 'Microphone gain';

export const ShowsTheGainWhereItCanChange: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText(gain)).toBeVisible();
    await expect(canvas.getByText('Volume')).toBeVisible();
  },
};

const serverKeepsVoice =
  'The voice and the language are kept on this Server. The next Conversation uses them and these instructions.';

export const GrokVoiceSaysTheServerKeepsIt: Story = {
  args: { voice: { status: 'loaded', settings: grokVoice } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(serverKeepsVoice)).toBeVisible();
    await expect(canvas.getByText(/Grok voice/)).toBeVisible();
  },
};

export const HidesTheGainWhereItCannotChange: Story = {
  args: { adjustsGain: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(gain)).toBeNull();
    await expect(canvas.getByText('Volume')).toBeVisible();
  },
};

// Four groups: the switch; the voice and what it is told; how a call behaves; this Device's sound.
export const GroupsTheRowsByWhatTheyChange: Story = {
  play: async ({ canvas }) => {
    await expect(
      inReadingOrder(canvas, [
        'Conversations',
        'Voice and instructions',
        'Conversation provider',
        'Language',
        'Instructions for every Conversation',
        'Opening note',
        'The voice and the language are kept on your ChatGPT account. The next Conversation uses them and these instructions.',
        'During a Conversation',
        'Say a short line when handing work over',
        'End a silent Conversation after',
        'These apply from the next Conversation.',
        'Microphone and speaker',
        gain,
        'Volume',
        'The microphone and speaker are kept on this Device. A running Conversation changes at once.',
      ]),
    ).toBe(true);
  },
};
