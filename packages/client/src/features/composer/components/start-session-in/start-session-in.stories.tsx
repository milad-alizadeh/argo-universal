import { newSessionProjects } from '@repo/mocks/app';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { fn } from 'storybook/test';
import { ServerScopeProvider } from '#lib/product/server-scope';
import { StartSessionIn } from './start-session-in';
import {
  connectedServer,
  pairedServer,
  pairedSeveralServers,
  reconnectingServer,
  severalServers,
  worktreeCheckout,
} from './start-session-in-fixtures';

const meta = {
  title: 'Composer/StartSessionIn',
  component: StartSessionIn,
  args: { ...connectedServer, onProjectChange: fn() },
  /*
   * StartSessionInProps is declared in start-session-types.ts, which react-docgen cannot follow
   * (docs/agents/storybook.md, "Docgen"), so the descriptions live here with the prop domain.
   */
  argTypes: {
    serverName: {
      control: 'text',
      description: 'The Server the Session will run on.',
    },
    serverConnected: {
      control: 'boolean',
      description:
        'The Server is answering; while it is not, the row says it is reconnecting.',
    },
    projects: {
      control: false,
      description: 'The Projects this Server knows.',
    },
    projectId: {
      control: 'select',
      options: newSessionProjects.map((project) => project.id),
      description: 'The Project the Session will start in.',
    },
    onProjectChange: { control: false },
    checkout: {
      control: false,
      description: 'The branch, and whether the Session takes a new worktree.',
    },
    disabled: {
      control: 'boolean',
      description: 'The Composer is sending or is itself disabled.',
    },
  },
} satisfies Meta<typeof StartSessionIn>;

export default meta;

type Story = StoryObj<typeof meta>;

// A phone looks at another computer's Server, so the Server line shows its name and connection dot.
const pairedScope = {
  id: 'macbook-key',
  name: 'MacBook Pro',
  serverDevice: false,
};

const asPaired: NonNullable<Story['decorators']> = [
  (Story) => (
    <ServerScopeProvider server={pairedScope}>
      <Story />
    </ServerScopeProvider>
  ),
];

// The Server is answering: the row reads Server, Project and checkout.
export const Connected: Story = { args: connectedServer };

// The Server is not answering: a warning dot and Reconnecting take the Server's place.
export const Reconnecting: Story = { args: reconnectingServer };

// The App holds another Server: a Server choice sits before the Project, on the Server the App is looking at.
export const SeveralServers: Story = { args: severalServers };

// The Project can take a worktree, so the checkout pill offers the choice instead of reading one fixed checkout.
export const WorktreeCheckout: Story = { args: worktreeCheckout };

// Paired with one Server: the Server line names it, with its connection dot, above the Project and checkout.
export const Paired: Story = { args: pairedServer, decorators: asPaired };

// Paired, with a second Server: the Server choice carries the chosen Server's connection dot.
export const PairedSeveralServers: Story = {
  args: pairedSeveralServers,
  decorators: asPaired,
};
