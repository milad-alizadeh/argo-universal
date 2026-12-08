import {
  newSessionCatalogs,
  newSessionProjects,
  serverInfo,
  recordedSessionOptions,
} from '@repo/mocks/app';
import { fn } from 'storybook/test';
import type { ComposerDraft } from '#features/composer';
import { startingFeed } from '#features/sessions';
import { ownServerId } from '#lib/product/server-scope';
import type { ReadySessionNewViewProps } from './session-new-view';

const [firstAgent] = newSessionCatalogs.bothAvailable;

const [firstProject] = newSessionProjects;

if (!firstAgent || !firstProject)
  throw new Error('Recorded mocks need an Agent and a Project.');

export const exampleProject = firstProject;

// New Session ready for a first prompt on the first Project and Agent, in a new worktree.
export const readyNewSession: ReadySessionNewViewProps = {
  serverName: serverInfo.name,
  connected: true,
  servers: [],
  serverId: ownServerId,
  onServerChange: fn(),
  projects: newSessionProjects,
  projectId: exampleProject.id,
  onProjectChange: fn(),
  agents: newSessionCatalogs.bothAvailable,
  onAgentChange: fn(),
  onAddAgents: fn(),
  configuration: {
    agent: firstAgent,
    configOptions: recordedSessionOptions(firstAgent.id),
    onConfigChange: fn(),
    checkout: { branch: 'main', newWorktree: true, onNewWorktreeChange: fn() },
  },
  draft: { text: '', attachments: [] },
  onDraftChange: fn(),
  onAttachImages: fn(),
  onAttachFiles: fn(),
  onDropFiles: fn(),
  onSend: fn(),
  canOpen: true,
  opening: false,
};

// A first prompt typed and ready to send.
export const typedDraft: ComposerDraft = {
  text: 'Fix the flaky login test',
  attachments: [],
};

// The typed first prompt sent, while the Session opens.
export const startingNewSession: Partial<ReadySessionNewViewProps> = {
  draft: typedDraft,
  opening: true,
  canOpen: false,
  starting: startingFeed(typedDraft, Date.now()),
};

// The start has run long: the Feed says it is still starting and Stop gives the prompt back.
export const startingSlowlyNewSession: Partial<ReadySessionNewViewProps> = {
  ...startingNewSession,
  starting: startingFeed(typedDraft, Date.now() - 25_000, true),
  onStopWaiting: () => {},
};

// A first prompt typed while the Session opens and takes this device's last choices.
export const openingNewSession: Partial<ReadySessionNewViewProps> = {
  draft: typedDraft,
  configuration: {
    ...readyNewSession.configuration,
    configOptions: [],
    opening: true,
  },
};
