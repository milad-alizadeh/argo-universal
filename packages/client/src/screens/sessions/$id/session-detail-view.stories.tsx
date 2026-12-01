import { withStack } from '@repo/kit/story-stack';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { fn } from 'storybook/test';
import type { FeedDelegated } from '#features/feed';
import type { ElicitationFormProps } from '#features/requests';
import { composerTodos } from '../../../../mocks/composer-mock';
import {
  elicitationProps,
  longQuestionRequest,
  questionsRequest,
  questionsValues,
} from '../../../../mocks/elicitation';
import { claudeDescribedRequest } from '../../../../mocks/requests/elicitation/claude-elicitation';
import { SessionDetailView } from './session-detail-view';
import { sessionPageBar } from './session-detail-view-bar.mocks';
import { changedSession } from './session-detail-view-changes-pill.mocks';
import { ConversationRehearsal } from './session-detail-view-conversation-rehearsal.mocks';
import {
  ElicitationPreview,
  elicitationSession,
} from './session-detail-view-elicitation.mocks';
import {
  estimatedContext,
  estimateSources,
} from './session-detail-view-fixtures';
import { FramedSessionPreview } from './session-detail-view-framed.mocks';
import { stoppedOverQueueSession } from './session-detail-view-stopped-queue.mocks';
import { subagentsSession } from './session-detail-view-subagents.mocks';
import { ConversationCallRehearsal } from './session-detail-view-undertone-call.mocks';
import {
  agentTalksSession,
  quietSession,
  restingCallSession,
  thinkingSession,
  youTalkSession,
} from './session-detail-view-undertone.mocks';
import { usageLimitsSession } from './session-detail-view-usage.mocks';
import {
  emptySession,
  idleSession,
  longSession,
  runningSession,
} from './session-detail-view.mocks';
import {
  desktopPluginActions,
  phonePluginActions,
  pluginActionsSession,
} from './session-header-actions.mocks';
import { skillOfferElicitation } from './skill-offer-elicitation';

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
export const LongFeed: Story = { args: { state: 'open', ...longSession } };

// A long Feed in the Frame: the rail's toggle collapses and expands the sidebar while the Feed keeps its layout and only slides.
export const LongFeedInFrame: Story = {
  args: { state: 'open', ...longSession },
  render: (args): React.JSX.Element => <FramedSessionPreview {...args} />,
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

// Press the voice button to start a call: the field says it is connecting, the light arrives under the Composer once it connects, and End takes it away.
export const ConversationStartsAndEnds: Story = {
  args: { state: 'open', ...idleSession },
  render: (): React.JSX.Element => <ConversationRehearsal />,
};

// Not on a call: the Composer rests, and the voice button starts one.
export const ConversationResting: Story = {
  args: { state: 'open', ...restingCallSession },
};

// The person talks: speech orange under the microphone's end of the Composer. Nothing is drawn over the Feed.
export const ConversationYouTalk: Story = {
  args: { state: 'open', ...youTalkSession },
};

// The Agent talks: info blue under the other end.
export const ConversationAgentTalks: Story = {
  args: { state: 'open', ...agentTalksSession },
};

// The Agent thinks: a faint blue in the middle that breathes.
export const ConversationThinking: Story = {
  args: { state: 'open', ...thinkingSession },
};

// Nobody speaks: a trace of orange says the call is still open.
export const ConversationQuiet: Story = {
  args: { state: 'open', ...quietSession },
};

// A call going round by itself, four seconds a part: the person talks, the Agent thinks, the Agent answers, then nobody speaks.
export const ConversationLightThroughACall: Story = {
  args: { state: 'open', ...quietSession },
  render: (): React.JSX.Element => <ConversationCallRehearsal />,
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
export const ChangesPill: Story = {
  args: changedSession,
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

const delegatedStory = (
  items: FeedDelegated[],
  elicitation?: ElicitationFormProps,
): Story => ({
  args: {
    state: 'open',
    ...runningSession,
    elicitation,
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

const delegatedSkillStory = (args: string): Story =>
  delegatedStory(
    [
      {
        type: 'delegated',
        id: 'offer',
        sourceSessionId: 'starter',
        title: 'the starter Session',
        kind: 'offered_skill',
        onOpen: fn(),
      },
    ],
    skillOfferElicitation(
      { id: 'offer', name: 'implement', arguments: args },
      fn(),
    ),
  );

export const DelegatedSkill = delegatedSkillStory('#12345');

export const DelegatedSkillLong = delegatedSkillStory(
  '#12345 Review changes in the destination Checkout and run the verification requested in the original Session.',
);
