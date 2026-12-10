import {
  SessionSlashCommandsInput,
  SessionSlashCommandsOutput,
} from '../sessions/agent-options';
import {
  SessionBranchesInput,
  SessionBranchesOutput,
  SessionChangesInput,
  SessionChangesOutput,
  SessionDiffInput,
  SessionDiffOutput,
} from '../sessions/changes';
import { SessionFeedInput, SessionFeedOutput } from '../sessions/feed';
import { SessionGetInput, SessionGetOutput } from '../sessions/get';
import {
  SessionListInput,
  SessionListOutput,
  SessionListView,
} from '../sessions/list';
import { SessionShellsInput, SessionShellsOutput } from '../sessions/shells';
import {
  SessionSubagentsInput,
  SessionSubagentsOutput,
} from '../sessions/subagent';
import type { OperationDefinition } from './index';
import { ServerTarget } from './paired-servers';

export const readerOperations = {
  'session.diff': {
    id: 'session.diff',
    label: 'Read Session diff',
    icon: 'diff',
    description:
      'Read a changed file’s unified diff in a Session Checkout, paged by diff lines.',
    params: SessionDiffInput,
    result: SessionDiffOutput,
    tier: 'read',
    policy: 'allow',
    keywords: ['git', 'patch', 'review', 'comparison'],
  },
  'session.changes': {
    id: 'session.changes',
    label: 'List Session changes',
    icon: 'changed-files',
    description:
      'Read changed files in a Session Checkout, paged by file, with totals for the whole comparison.',
    params: SessionChangesInput,
    result: SessionChangesOutput,
    tier: 'read',
    policy: 'allow',
    keywords: ['git', 'files', 'review', 'comparison'],
  },
  'session.feed': {
    id: 'session.feed',
    label: 'Read Session messages',
    icon: 'message',
    description:
      'Read recent Agent messages, with older pages by cursor; excludes thoughts, prompts and Tool calls.',
    params: SessionFeedInput.extend({ server: ServerTarget }),
    result: SessionFeedOutput,
    tier: 'read',
    policy: 'allow',
    keywords: ['feed', 'history', 'messages', 'review'],
  },
  'session.get': {
    id: 'session.get',
    label: 'Read Session',
    icon: 'message',
    description:
      'Read a Session snapshot with its current Turn and pending input. This leaves its Agent closed if it was closed. Omit server to check locally, then on reachable paired Servers.',
    params: SessionGetInput.extend({ server: ServerTarget }),
    result: SessionGetOutput,
    tier: 'read',
    policy: 'allow',
    keywords: ['snapshot', 'status', 'progress'],
  },
  'session.list': {
    id: 'session.list',
    label: 'List Sessions',
    icon: 'sessions',
    description:
      'List non-archived Sessions across all Projects on this Server, ordered by most recent activity, with compact items by default. Pass projectId to filter, archived true or all for archived Sessions, view full for full details, or server for a paired Server.',
    params: SessionListInput.extend({
      view: SessionListView.optional(),
      server: ServerTarget,
    }),
    result: SessionListOutput,
    tier: 'read',
    policy: 'allow',
    keywords: ['conversations', 'history', 'search'],
  },
  'session.listAgents': {
    id: 'session.listAgents',
    label: 'List Session Agents',
    icon: 'agent',
    description:
      'List ACP-reported subagents for a Session with their latest Turn state and metrics.',
    params: SessionSubagentsInput,
    result: SessionSubagentsOutput,
    tier: 'read',
    policy: 'allow',
    keywords: ['acp', 'subagents', 'children'],
  },
  'session.listShells': {
    id: 'session.listShells',
    label: 'List Session Shells',
    icon: 'terminal',
    description:
      'List the Shells recorded for a Session with their running state and whether they can be stopped.',
    params: SessionShellsInput,
    result: SessionShellsOutput,
    tier: 'read',
    policy: 'allow',
    keywords: ['terminal', 'command', 'process'],
  },
  'session.listBranches': {
    id: 'session.listBranches',
    label: 'List Session branches',
    icon: 'branch',
    description:
      'List the live branches a Session Checkout can be compared against, with their full Git refs.',
    params: SessionBranchesInput,
    result: SessionBranchesOutput,
    tier: 'read',
    policy: 'allow',
    keywords: ['git', 'compare', 'diff'],
  },
  'session.listSlashCommands': {
    id: 'session.listSlashCommands',
    label: 'List Slash commands',
    icon: 'sparkle',
    description:
      "List the Slash commands, the repository's skills among them, that a Session's Agent or an Agent in a Project offers. Send `/name args` as a Prompt to run one as the person would type it.",
    params: SessionSlashCommandsInput,
    result: SessionSlashCommandsOutput,
    tier: 'read',
    policy: 'allow',
    keywords: ['skills', 'commands', 'workflow', 'delegate', 'prompt'],
  },
} as const satisfies Record<string, OperationDefinition>;
