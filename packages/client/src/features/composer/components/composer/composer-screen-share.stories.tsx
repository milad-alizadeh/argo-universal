import { Button } from '@repo/kit/primitives/actions/button';
import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { Icon } from '@repo/kit/primitives/content/icon';
import { Text } from '@repo/kit/primitives/content/text';
import { newSessionCatalogs } from '@repo/mocks/app';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { Platform, View } from 'react-native';
import { action } from 'storybook/actions';
import { SessionColumn } from '#lib/product/session-column';
import {
  composerProps,
  type ComposerMockProps,
} from '../../../../../mocks/composer-mock';
import { Composer } from './composer';
import { startedSessionComposer } from './composer-fixtures';

/*
 * Options for showing that this Device shares its screen with the Session, and stopping it. Not built into the App
 * yet: Milad picks one. Each uses existing kit pieces in a slot the Composer already has.
 */

const [firstAgent] = newSessionCatalogs.bothAvailable;

if (!firstAgent) throw new Error('Recorded catalog needs an available Agent.');

const stop = action('stop sharing');

// A card above a phone's Composer, the wide tray's own row on a wide window, as the stopped-Turn callout is drawn.
const calloutClass =
  'mb-2 w-full flex-row items-center gap-3 rounded-2xl bg-card py-2 pr-2 pl-4 shadow-card ios:pr-4 wide:mb-0 wide:rounded-none wide:bg-transparent wide:p-3 wide:shadow-none';

function SharingCallout(): React.JSX.Element {
  return (
    <View
      role="status"
      accessibilityLabel="Sharing your screen"
      className={calloutClass}
    >
      <Icon name="share-screen" tone="danger" />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text>Sharing your screen</Text>
        <Text role="secondary" tone="muted">
          The Agent sees the newest picture when it asks.
        </Text>
      </View>
      <Button label="Stop" variant="text" onPress={stop} />
    </View>
  );
}

// One line, no explanation: the icon, the words and Stop.
function SharingLine(): React.JSX.Element {
  return (
    <View
      role="status"
      accessibilityLabel="Sharing your screen"
      className={calloutClass}
    >
      <Icon name="share-screen" tone="danger" />
      <View className="min-w-0 flex-1">
        <Text>Sharing your screen</Text>
      </View>
      <IconButton
        icon="stop"
        variant="secondary"
        size="sm"
        accessibilityLabel="Stop sharing"
        onPress={stop}
      />
    </View>
  );
}

const meta = {
  title: 'Composer/ComposerScreenShare',
  // Design options for Milad, drawn through the Composer's own callout slot; the Composer's props page is Composer's.
  tags: ['!autodocs'],
  render: (args): React.JSX.Element => (
    <SessionColumn>
      <Composer {...composerProps(args)} />
    </SessionColumn>
  ),
  parameters: {
    previewPadding: false,
    screenPreview: Platform.OS !== 'web',
  },
  args: {
    ...startedSessionComposer,
    initialAgent: firstAgent.id,
    onDraftChange: action('edit draft'),
    onAttachImages: action('attach images'),
    onSend: action('send prompt'),
    screenShare: {
      sharing: true,
      onStart: action('share screen'),
      onStop: stop,
    },
  },
} satisfies Meta<ComposerMockProps>;

export default meta;

type Story = StoryObj<typeof meta>;

// Option A: a callout with a line saying what the Agent sees, and Stop.
export const OptionACallout: Story = {
  args: { callout: <SharingCallout /> },
};

// Option B: one line with a Stop button.
export const OptionBLine: Story = {
  args: { callout: <SharingLine /> },
};

// Option C: nothing on screen; the plus menu's row reads "Stop sharing screen" while a share runs.
export const OptionCMenuOnly: Story = {};
