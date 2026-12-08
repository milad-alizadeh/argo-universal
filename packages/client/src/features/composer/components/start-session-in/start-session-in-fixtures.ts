import { newSessionProjects, serverInfo } from '@repo/mocks/app';
import { ownServerId, ownServerName } from '#lib/product/server-scope';
import type { StartSessionInProps } from './start-session-in';

// A story supplies the Project callback; a fixture is the Server, the Projects and the checkout.
type StartSessionInFixture = Omit<StartSessionInProps, 'onProjectChange'>;

const [firstProject] = newSessionProjects;

if (!firstProject) throw new Error('New Session mocks need a Project.');

// The Server answering, on its main checkout.
export const connectedServer = {
  serverName: serverInfo.name,
  serverConnected: true,
  servers: [],
  serverId: ownServerId,
  onServerChange: (): void => {},
  projects: newSessionProjects,
  projectId: firstProject.id,
  checkout: { branch: 'main', newWorktree: false },
} satisfies StartSessionInFixture;

// The Project can take a worktree, so the checkout choice is offered rather than fixed.
export const worktreeCheckout = {
  ...connectedServer,
  checkout: {
    branch: 'main',
    newWorktree: true,
    onNewWorktreeChange: (): void => {},
  },
} satisfies StartSessionInFixture;

// The Server is not answering: it names itself with a warning dot and says it is reconnecting.
export const reconnectingServer = {
  ...connectedServer,
  serverConnected: false,
} satisfies StartSessionInFixture;

// The App holds a paired Server too: a Server choice sits before the Project, and the Session runs on the one chosen.
export const severalServers = {
  ...connectedServer,
  servers: [
    { value: ownServerId, label: ownServerName },
    { value: 'mini-key', label: 'Mac mini' },
  ],
  serverId: 'mini-key',
} satisfies StartSessionInFixture;

// A phone paired with another computer's Server, on a new worktree: the Server's name and its connection dot head the choices.
export const pairedServer = {
  ...connectedServer,
  serverName: 'MacBook Pro',
  checkout: {
    branch: 'main',
    newWorktree: true,
    onNewWorktreeChange: (): void => {},
  },
} satisfies StartSessionInFixture;

// The paired phone holds a second Server: the Server choice heads the stack, with the chosen Server's connection dot.
export const pairedSeveralServers = {
  ...pairedServer,
  servers: [
    { value: 'macbook-key', label: 'MacBook Pro' },
    { value: 'mini-key', label: 'Mac mini' },
  ],
  serverId: 'macbook-key',
} satisfies StartSessionInFixture;
