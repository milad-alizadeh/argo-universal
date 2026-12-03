import { Screen } from '@repo/kit/primitives/scaffolds/screen';
import { SectionModalPage } from '@repo/kit/primitives/scaffolds/section-modal';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { fn, within } from 'storybook/test';
import { ScaffoldMock } from '../../features/frame/scaffold/scaffold.mocks';
import { AgentListView } from './agents/agent-list-view';
import { pageRows } from './agents/agent-list-view.mocks';
import agentMeta from './agents/agent-list-view.stories';
import { ConversationDetailView } from './conversation/conversation-detail-view';
import { longVoiceCatalog } from './conversation/conversation-detail-view-fixtures';
import type { ConversationDetailViewProps } from './conversation/conversation-detail-view-props';
import { openModalVoicePicker } from './conversation/conversation-detail-view.mocks';
import conversationMeta from './conversation/conversation-detail-view.stories';
import { SettingsListView } from './settings-list/settings-list-view';
import { readySettings } from './settings-list/settings-list-view-fixtures';

const meta = {
  title: 'Screens/Settings/Settings modal',
  parameters: { screenPreview: true },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

type Page = 'agents' | 'conversation';

function SettingsPreview({
  page,
  voice = conversationMeta.args.voice,
}: {
  page: Page;
  voice?: ConversationDetailViewProps['voice'];
}): ReactElement {
  const list = (
    <Screen title="Settings" search={{ label: 'Search Settings' }}>
      <SettingsListView
        {...readySettings}
        selectedPath={`/settings/${page}`}
        onSelect={fn()}
        onThemeChange={fn()}
      />
    </Screen>
  );

  const detail =
    page === 'agents' ? (
      <AgentListView {...agentMeta.args} agents={pageRows()} />
    ) : (
      <ConversationDetailView {...conversationMeta.args} voice={voice} />
    );

  return (
    <>
      <ScaffoldMock selectedSection="sessions" />
      <SectionModalPage
        modal={{ label: 'Settings', list, onClose: fn() }}
        renderPage={(content) => <View className="flex-1">{content}</View>}
      >
        {detail}
      </SectionModalPage>
    </>
  );
}

export const Agents: Story = {
  render: () => <SettingsPreview page="agents" />,
};

export const Conversation: Story = {
  render: () => <SettingsPreview page="conversation" />,
};

export const VoicePopover: Story = {
  render: () => (
    <SettingsPreview
      page="conversation"
      voice={{ status: 'loaded', settings: longVoiceCatalog }}
    />
  ),
  play: async ({ canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    await openModalVoicePicker(page, userEvent);
  },
};
