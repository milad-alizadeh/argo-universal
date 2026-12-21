import { withStack } from '@repo/kit/story-stack';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { fn } from 'storybook/test';
import type { FeedDelegated } from '#features/feed';
import {
  composerTodos,
  composerTodosDone,
} from '../../../../mocks/composer-mock';
import {
  elicitationProps,
  longQuestionRequest,
  questionsRequest,
  questionsValues,
} from '../../../../mocks/elicitation';
import { claudeDescribedRequest } from '../../../../mocks/requests/elicitation/claude-elicitation';
import { SessionDetailView } from './session-detail-view';
import { sessionPageBar } from './session-detail-view-bar.mocks';
import {
  changedLongSession,
  changedSession,
} from './session-detail-view-changes-entry.mocks';
import { ConversationRehearsal } from './session-detail-view-conversation-rehearsal.mocks';
import { ConversationReplayView } from './session-detail-view-conversation-replay.mocks';
import {
  ElicitationPreview,
  elicitationSession,
} from './session-detail-view-elicitation.mocks';
import {
  ConfigurationOverFeed as configurationOverFeed,
  estimatedContext,
  estimateSources,
  onEarlierAccount,
} from './session-detail-view-fixtures';
import { FramedSessionPreview } from './session-detail-view-framed.mocks';
import { stoppedOverQueueSession } from './session-detail-view-stopped-queue.mocks';
import { subagentsSession } from './session-detail-view-subagents.mocks';
import { usageLimitsSession } from './session-detail-view-usage.mocks';
import {
  emptySession,
  idleSession,
  fastFlingSession,
  longSession,
  runningSession,
} from './session-detail-view.mocks';
import {
  desktopPluginActions,
  phonePluginActions,
  pluginActionsSession,
} from './session-header-actions.mocks';

const meta = {
  title: 'Screens/Sessions/Session',
  component: SessionDetailView,
  parameters: { screenPreview: true },
  argTypes: {
    state: { control: 'select', options: ['open', 'opening', 'failed'] },
  },
} satisfies Meta<typeof SessionDetailView>;

export default meta;

type Story = StoryObj<typeof meta>;

// A Turn running: the header's clock, the Feed's live line, and the Composer offering Stop.
export const Running: Story = { args: { state: 'open', ...runningSession } };

// The Agent reported a 5-hour window, a weekly window, and monthly spending.
export const UsageLimits: Story = {
  args: { state: 'open', ...usageLimitsSession },
};

// An open Session's Usage detail offers Handoff to another Agent.
const withUsageHandoff = (
  composer: typeof usageLimitsSession.composer,
): typeof usageLimitsSession.composer => {
  const { status } = composer;

  return status?.usage
    ? {
        ...composer,
        status: { ...status, usage: { ...status.usage, onHandoff: fn() } },
      }
    : composer;
};

// The closed Usage control draws the same with or without an account, so this story opens its detail.
const openUsage: Story['play'] = async ({ canvas, userEvent }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Usage' }));
};

// The detail with no Agent account known: the limits alone. An account's own states live on UsageControl.
export const UsageDetail: Story = {
  args: {
    state: 'open',
    ...usageLimitsSession,
    composer: withUsageHandoff(usageLimitsSession.composer),
  },
  play: openUsage,
};

// The last Turn ended in an error: the Retry card above the Composer, which keeps its prompt.
export const StoppedTurn: Story = {
  args: {
    state: 'open',
    ...longSession,
    composer: { ...longSession.composer, placeholder: 'Message the Agent' },
    stoppedTurn: {
      reason: 'The Server restarted during this Turn',
      onRetry: fn(),
    },
  },
};

// A paused queue above the stopped Turn: both are sections of the Composer's one tray.
export const StoppedTurnOverQueue: Story = {
  args: { state: 'open', ...stoppedOverQueueSession },
};

// Every recording in turn, so the Feed scrolls under a pinned header and Composer.
export const LongFeed: Story = {
  args: { state: 'open', ...fastFlingSession },
};

// A long Feed in the Frame: the rail's toggle collapses and expands the sidebar while the Feed keeps its layout and only slides.
export const LongFeedInFrame: Story = {
  args: { state: 'open', ...longSession },
  render: (args): React.JSX.Element => <FramedSessionPreview {...args} />,
};

export const ConfigurationOverFeed: Story = {
  args: {
    ...configurationOverFeed,
    composer: {
      ...configurationOverFeed.composer,
      configuration: {
        ...configurationOverFeed.composer.configuration,
        onConfigChange: fn(),
      },
    },
  },
  render: (args): React.JSX.Element => <FramedSessionPreview {...args} />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Agent and model' }),
    );
  },
};

// The Plugins' Session bar lines: a Workbench card each on a wide window; under the header on a narrow one, the first Plugin shown and two more behind "+2".
export const SessionBar: Story = {
  args: {
    state: 'open',
    ...longSession,
    bar: sessionPageBar,
  },
  render: (args): React.JSX.Element => <FramedSessionPreview {...args} />,
};

export const Empty: Story = {
  args: { state: 'open', ...emptySession },
  render: (args): React.JSX.Element => <FramedSessionPreview {...args} />,
};

// The Connection is down: the draft stays editable but Send waits.
export const Disconnected: Story = {
  args: {
    state: 'open',
    ...idleSession,
    composer: { ...idleSession.composer, sendable: false },
  },
};

// Archived: the Feed reads as before; a banner takes the Composer's place.
export const Archived: Story = {
  args: { state: 'open', ...idleSession, archived: true },
};

// The Agent is now signed in to another account: the Pill above the Composer names the account this Session stays on.
export const EarlierAccount: Story = { args: onEarlierAccount };

// Files dragged over the window: the pane below the header shows where they land, and the Feed recedes behind the label.
export const DraggingFiles: Story = {
  args: { state: 'open', ...runningSession },
  play: async ({ canvasElement }) => {
    const transfer = new DataTransfer();

    transfer.items.add(new File(['# Notes'], 'notes.md'));
    canvasElement.dispatchEvent(
      new DragEvent('dragenter', { bubbles: true, dataTransfer: transfer }),
    );
  },
};

// Press the voice button to start a call: the band opens along the Composer's edge while it connects, settles into listening, and End takes it away.
export const ConversationStartsAndEnds: Story = {
  args: { state: 'open', ...idleSession },
  render: (): React.JSX.Element => <ConversationRehearsal />,
};

// A call replayed at the Feed's end: the person's words, the answer streaming in bursts, and the voice reading it out.
export const ConversationReplay: Story = {
  args: { state: 'open', ...idleSession },
  render: (): React.JSX.Element => <ConversationReplayView />,
};

export const Opening: Story = { args: { state: 'opening' } };

// The page behind the failure's toast stays blank, whether or not the Server gave a reason.
export const Failed: Story = { args: { state: 'failed' } };

// The Elicitation's sheet takes the Composer's place until the reader answers.
export const Elicitation: Story = {
  args: elicitationSession(
    elicitationProps({ request: questionsRequest, values: questionsValues }),
  ),
  render: (args): React.JSX.Element => <ElicitationPreview {...args} />,
};

// A question whose answers each say what they do: the tray shows it whole.
export const DescribedElicitation: Story = {
  args: elicitationSession(
    elicitationProps({ request: claudeDescribedRequest }),
  ),
  render: Elicitation.render,
};

// A question taller than the Composer's tray scrolls its choices inside it, its title and actions in view.
export const LongElicitation: Story = {
  args: elicitationSession(elicitationProps({ request: longQuestionRequest })),
  render: Elicitation.render,
};

// The header opens the same Subagents list as the phone Composer, inside the Frame's Inspector.
export const Subagents: Story = {
  args: subagentsSession,
  render: (args): React.JSX.Element => <FramedSessionPreview {...args} />,
};

// Plugins' header actions as a desktop places them: the first beside "…", the rest inside it after Rename and Archive.
export const PluginActions: Story = {
  args: pluginActionsSession(desktopPluginActions()),
  render: (args): React.JSX.Element => <FramedSessionPreview {...args} />,
};

// As iOS and Android place them: every Plugin action inside "…".
export const PluginActionsOnPhone: Story = {
  decorators: [withStack()],
  args: pluginActionsSession(phonePluginActions(), {
    ...idleSession.header,
    menu: idleSession.header.menu && {
      ...idleSession.header.menu,
      handoff: { pending: false, onPress: fn() },
    },
  }),
  render: (args): React.JSX.Element => <FramedSessionPreview {...args} />,
};

// The Checkout has changes: the Composer's Changes pill shows their files and lines, centred above it.
export const ChangesEntry: Story = {
  args: changedSession,
  render: (args): React.JSX.Element => <FramedSessionPreview {...args} />,
};

// A long Feed scrolled to its end: the last row rests above the Changes pill, and Jump to latest is gone.
export const ChangesEntryAtFeedEnd: Story = {
  args: changedLongSession,
  render: (args): React.JSX.Element => <FramedSessionPreview {...args} />,
};

export const EstimatedContext: Story = {
  args: estimatedContext,
  argTypes: {
    composer: {
      name: 'Estimate source',
      control: 'select',
      options: Object.keys(estimateSources),
      mapping: estimateSources,
    },
  },
};

// Changes and Todos share the phone's pill row.
export const ChangesAndTodos: Story = {
  args: {
    ...changedSession,
    state: 'open',
    composer: { ...idleSession.composer, status: { plan: composerTodos } },
  },
  render: (args): React.JSX.Element => <FramedSessionPreview {...args} />,
};

// A long Feed scrolled under a wide window's two trays, so their glass shows the Feed through it as the card's does.
export const TraysOverFeed: Story = {
  args: {
    state: 'open',
    ...longSession,
    composer: {
      ...longSession.composer,
      status: {
        plan: composerTodosDone,
        usage: {
          limits: [
            { label: '5-hour limit', usedPercent: 95, resets: 'Resets in 1h' },
          ],
        },
        context: { used: 110_000, size: 1_000_000, onCompact: fn() },
      },
    },
  },
  render: (args): React.JSX.Element => <FramedSessionPreview {...args} />,
};

const delegatedStory = (items: FeedDelegated[]): Story => ({
  args: {
    state: 'open',
    ...runningSession,
    feed: {
      ...runningSession.feed,
      items: [...runningSession.feed.items, ...items],
    },
  },
});

export const DelegatedInput = delegatedStory([
  {
    type: 'delegated',
    id: 'permission',
    sourceSessionId: 'reviewer',
    title: 'Review the checkout',
    kind: 'permission',
    onOpen: fn(),
  },
  {
    type: 'delegated',
    id: 'question',
    sourceSessionId: 'tester',
    title: 'Run the checks',
    kind: 'elicitation',
    onOpen: fn(),
  },
]);
