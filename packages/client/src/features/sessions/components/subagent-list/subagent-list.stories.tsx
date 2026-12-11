import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { JSX } from 'react';
import { View } from 'react-native';
import { action } from 'storybook/actions';
import { SubagentList } from './subagent-list';
import {
  allFinishedSubagents,
  everyRoleSubagents,
  finishedWorkflowAgents,
  noSubagents,
  oneRunningSubagent,
  runningWorkflowAgents,
  severalMixedSubagents,
  workflowOnlyAgents,
} from './subagent-list-fixtures';

const meta = {
  title: 'Sessions/SubagentList',
  component: SubagentList,
  parameters: { screenPreview: true },
  decorators: [
    (Story): JSX.Element => (
      <View className="w-full max-w-96 flex-1">
        <Story />
      </View>
    ),
  ],
  /*
   * SubagentListProps is declared in subagent-list-types.ts, which react-docgen cannot follow
   * (docs/agents/storybook.md, "Docgen"), so the descriptions live here.
   */
  argTypes: {
    subagents: {
      control: false,
      description:
        'The Session’s Subagents, grouped by activity, preserving spawn order in each section.',
    },
    workflows: {
      control: false,
      description:
        'Background workflows: each is a parent row with its agents nested under it and its phases as the step bar.',
    },
    onSelect: {
      control: false,
      description: 'Opens that Subagent’s own Feed.',
    },
    now: { description: 'Fixed time for stories and tests.' },
  },
  args: { ...severalMixedSubagents, onSelect: action('Open Subagent Feed') },
} satisfies Meta<typeof SubagentList>;

export default meta;

type Story = StoryObj<typeof meta>;

// Running and waiting Agents precede finished and cancelled Agents.
export const SeveralMixed: Story = { args: severalMixedSubagents };

export const OneRunning: Story = { args: oneRunningSubagent };

export const AllFinished: Story = { args: allFinishedSubagents };

// Each Agent role draws its own mark, in its own colour.
export const EveryRole: Story = { args: everyRoleSubagents };

// A running workflow is a parent in the Running section: its phases draw the step bar and its agents nest under it.
export const RunningWorkflow: Story = { args: runningWorkflowAgents };

// A finished workflow moves to Done with every agent's model, time and tokens.
export const FinishedWorkflow: Story = { args: finishedWorkflowAgents };

// A Session whose only Agents are a workflow's still offers the list.
export const WorkflowOnly: Story = { args: workflowOnlyAgents };

// With no Subagents the list returns null, so this story draws nothing.
export const None: Story = { args: noSubagents };
