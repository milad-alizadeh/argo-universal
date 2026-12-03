import { List } from '@repo/kit/primitives/lists/list';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { action } from 'storybook/actions';
import { SessionRow, type SessionRowProps } from './session-row';
import {
  type SessionRowCall,
  SessionRowCallProvider,
} from './session-row-call';
import {
  connectingConversation,
  mutedConversation,
  liveConversation,
} from './session-row-call-fixtures';
import {
  archivedSession,
  checkoutChangesSession,
  checkoutChangesShellSession,
  failedSession,
  idleSession,
  needsInputSession,
  pluginItemsSession,
  runningSession,
  selectedSession,
  unreadSession,
} from './session-row-fixtures';
import {
  crowdedMetaSession,
  pullRequestItemsSession,
} from './session-row-pull-request-fixtures';
import { SidebarRowsProvider } from './session-row-sidebar';
import {
  backgroundWorkSession,
  todosLeftSession,
} from './session-row-todos-fixtures';

const meta = {
  title: 'Sessions/SessionRow',
  component: SessionRow,
  parameters: { previewPadding: false },
  /*
   * SessionRowProps is declared in session-row-props.ts, which react-docgen cannot follow
   * (docs/agents/storybook.md, "Docgen"), so the descriptions live here with the prop domain.
   */
  argTypes: {
    selected: {
      control: 'boolean',
      description:
        'The open Session, on a layout wide enough to show a selection.',
    },
    age: {
      control: 'text',
      description:
        'How long ago the Session was last active: it ends a quiet Session\u2019s title line.',
    },
    session: { control: false, description: 'The Session the row draws.' },
    pullRequest: {
      control: false,
      description: 'The Change this Session opened, drawn as its stage glyph.',
    },
  },
  args: { ...runningSession, onSelect: action('select Session') },
} satisfies Meta<typeof SessionRow>;

export default meta;

type Story = StoryObj<typeof meta>;

// A working Session shows no time, and its progress pie fills as plan steps are done.
export const Running: Story = {
  args: runningSession,
  play: async ({ canvas, userEvent }) => {
    await userEvent.unhover(canvas.getByRole('button'));
  },
};

// A phone draws the sidebar row's anatomy at phone type, in a grouped card: the bare logo, then the progress pie at the end.
export const PhoneLook: Story = {
  args: {
    ...runningSession,
    session: { ...runningSession.session, plan: { done: 3, total: 5 } },
  },
  decorators: [
    (Row) => (
      <SidebarRowsProvider value={false}>
        <View className="w-full">
          <List appearance="grouped">
            <Row />
          </List>
        </View>
      </SidebarRowsProvider>
    ),
  ],
};

// The last plan step underway: the pie fills three quarters, never a full ring.
export const LastTodoUnderway: Story = {
  args: {
    ...runningSession,
    session: {
      ...runningSession.session,
      plan: { done: 3, inProgress: 1, total: 4 },
    },
  },
};

// Waiting on you: the time ends the title line, then the warning dot.
export const NeedsInput: Story = { args: needsInputSession };

// A failed Session's dot reads red, and its failed Subagents show beside a closed Change.
export const Failed: Story = { args: failedSession };

// Nothing is running: no status dot ends the row, and a finished Plan draws no pie.
export const Idle: Story = { args: idleSession };

// The Turn ended with plan steps left and nothing running: a muted pie in the dot's place.
export const TodosLeft: Story = { args: todosLeftSession };

// The Turn ended but a Background Task still runs: the count keeps its dot, and the pie stays green and pulses.
export const BackgroundWork: Story = { args: backgroundWorkSession };

// Unread: the title is semibold.
export const Unread: Story = { args: unreadSession };

// The selected row on a wide layout.
export const Selected: Story = { args: selectedSession };

// The meta's default args carry a Change, and Storybook keeps a default an `undefined` arg would clear.
const noChange: Story['render'] = (args) => (
  <SessionRow {...args} pullRequest={undefined} />
);

// With no Change, the Checkout's line totals end the meta line: green additions, red deletions.
export const CheckoutChanges: Story = {
  args: checkoutChangesSession,
  render: noChange,
};

// A running Shell's count follows the totals.
export const CheckoutChangesWithShell: Story = {
  args: checkoutChangesShellSession,
  render: noChange,
};

// An archived Session ends its meta line on the Archived pill.
export const Archived: Story = { args: archivedSession };

const onCall =
  (call: SessionRowCall) =>
  (Row: React.ComponentType): React.JSX.Element => (
    <SessionRowCallProvider value={call}>
      <Row />
    </SessionRowCallProvider>
  );

// A Conversation is attached: the waveform takes the status slot and the timer appears below the title.
export const InAConversation: Story = {
  args: idleSession,
  decorators: [onCall(liveConversation)],
};

// The call is still connecting: the bars show without a time until it connects.
export const ConversationConnecting: Story = {
  args: idleSession,
  decorators: [onCall(connectingConversation)],
};

// The call's microphone is muted: mic.slash in the status slot and "Muted" in the metadata.
export const ConversationMuted: Story = {
  args: idleSession,
  decorators: [onCall(mutedConversation)],
};

const openPluginPage = action('open Plugin page');

// Plugin items follow Argo's own on the meta line, each with its icon and tone; "+2" lists the rest by Plugin.
export const PluginItems: Story = {
  args: { ...pluginItemsSession, onOpenPluginPage: openPluginPage },
};

// A pull request item draws the Change stage mark and tone the Workbench draws, not its Plugin's glyph.
export const PullRequestItems: Story = { args: pullRequestItemsSession };

// A sidebar row just too narrow for every item: Argo's that do not fit beside the Plugin items join "+N" whole.
const crowdedMetaWidth = 280;

export const CrowdedMeta: Story = {
  args: crowdedMetaSession,
  decorators: [
    (Row) => (
      <View style={{ width: crowdedMetaWidth }}>
        <Row />
      </View>
    ),
  ],
};

// A checkpoint every 1.5 seconds: the fill springs from 1 to 2 to 3 of 4 done, then starts over.
const checkpointMilliseconds = 1500;

const planTotal = 4;

const nextDone = (done: number): number => (done % (planTotal - 1)) + 1;

function useSteppingDone(): number {
  const [done, setDone] = useState(1);

  useEffect(() => {
    const timer = setInterval(() => setDone(nextDone), checkpointMilliseconds);

    return (): void => clearInterval(timer);
  }, []);

  return done;
}

function SteppingPlanRow(args: SessionRowProps): React.JSX.Element {
  const done = useSteppingDone();
  // The next step is always underway; the pie pulses while the Session runs.
  const plan = { done, inProgress: done < planTotal ? 1 : 0, total: planTotal };

  return <SessionRow {...args} session={{ ...args.session, plan }} />;
}

export const TodoSteps: Story = {
  name: 'Plan steps',
  args: runningSession,
  render: (args) => <SteppingPlanRow {...args} />,
};
