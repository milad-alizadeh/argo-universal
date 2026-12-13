import {
  SessionArchiveInput,
  SessionArchiveOutput,
  SessionUnarchiveInput,
  SessionUnarchiveOutput,
} from '../sessions/archive';
import { SessionCancelInput, SessionCancelOutput } from '../sessions/cancel';
import { SessionHandoffInput } from '../sessions/handoff';
import { SessionNewOutput, SessionNewParams } from '../sessions/new';
import { SessionPromptInput, SessionPromptOutput } from '../sessions/prompt';
import { SessionRenameOutput, SessionRenameParams } from '../sessions/rename';
import {
  SessionSavePlanInput,
  SessionSavePlanOutput,
} from '../sessions/save-plan';
import {
  SessionSetConfigOptionInput,
  SessionSetConfigOptionOutput,
} from '../sessions/set-config-option';
import type { OperationDefinition } from './index';
import { ServerTarget } from './paired-servers';
import { scheduleOperations } from './schedules';
import { sessionAgentOperations } from './session-agent-operations';
import { queueOperations } from './session-queue-operations';
import { sessionRestartOperations } from './session-restart-operations';
import { shellOperations } from './shells';

export const sessionOperations = {
  ...scheduleOperations,
  ...queueOperations,
  'session.new': {
    id: 'session.new',
    label: 'Start Session',
    icon: 'new-session',
    description:
      'Start a Session with an optional first Prompt. A Session may pass the `starter` Checkout to run the new Session in its own working tree, uncommitted changes included. A worktree Checkout can name its branch. If that branch is held by a clean unowned linked worktree, the conflict reports its path and offers a retry with checkout.takenBranch.',
    params: SessionNewParams.extend({ server: ServerTarget }),
    result: SessionNewOutput,
    tier: 'act',
    policy: 'allow',
    keywords: ['create', 'delegate', 'agent', 'parallel', 'subagent'],
  },
  'session.handoff': {
    id: 'session.handoff',
    label: 'Handoff Session',
    icon: 'arrow-right',
    description:
      "Continue a Session in a fresh Session in the same Checkout, on its own Agent or another Installed Agent. With the `summary` handover the Session's Agent writes a handoff document first; with `transcript`, for an Agent whose Usage limit is spent, Argo writes a transcript of the whole Session from the Feed, which the new Agent reads at a higher token cost.",
    params: SessionHandoffInput,
    result: SessionNewOutput,
    tier: 'act',
    policy: 'person-only',
    keywords: ['handoff', 'continue', 'checkout', 'switch', 'agent', 'limit'],
  },
  'session.prompt': {
    id: 'session.prompt',
    label: 'Prompt Session',
    icon: 'message',
    description:
      'Send a prompt to a Session. An idle Session starts a Turn; a busy one takes it into its running Turn when its Agent supports steering, and otherwise queues it. The result says which: started, steered or queued.',
    params: SessionPromptInput.extend({ server: ServerTarget }),
    result: SessionPromptOutput,
    tier: 'act',
    policy: 'allow',
    keywords: ['message', 'steer', 'queue', 'continue', 'agent'],
  },
  'session.closeFollowThrough': {
    id: 'session.closeFollowThrough',
    label: 'Close delegated follow-through',
    icon: 'close',
    description: 'Close this Session’s delegated follow-through.',
    params: SessionCancelInput.partial(),
    result: SessionCancelOutput,
    tier: 'act',
    policy: 'allow',
    keywords: ['delegate', 'stop', 'follow-through'],
  },
  'session.cancel': {
    id: 'session.cancel',
    label: 'Cancel Session',
    icon: 'close',
    description: 'Cancel the selected Session’s running Turn.',
    params: SessionCancelInput,
    result: SessionCancelOutput,
    tier: 'act',
    policy: 'allow',
    keywords: ['stop', 'interrupt', 'turn'],
  },
  'session.archive': {
    id: 'session.archive',
    label: 'Archive Session',
    icon: 'archive',
    description:
      'Archive a Session. Undo restores it during the Undo window. Cleanup keeps Checkouts with uncommitted work unless the person approves removal in the App.',
    params: SessionArchiveInput.extend({ server: ServerTarget }),
    result: SessionArchiveOutput,
    tier: 'act',
    policy: 'allow',
    keywords: ['archive', 'remove', 'checkout'],
  },
  'session.unarchive': {
    id: 'session.unarchive',
    label: 'Unarchive Session',
    icon: 'archive',
    description:
      'Restore an archived Session. During the Undo window this is Undo. After the window, recreate its Checkout from the saved branch so it can be prompted again. Schedules stay paused.',
    params: SessionUnarchiveInput.extend({ server: ServerTarget }),
    result: SessionUnarchiveOutput,
    tier: 'act',
    policy: 'allow',
    keywords: ['restore', 'undo', 'archive'],
  },
  ...shellOperations,
  'session.setConfigOption': {
    id: 'session.setConfigOption',
    label: 'Set Session option',
    icon: 'settings',
    description:
      'Apply an Agent configuration choice to a Session and return its current options.',
    params: SessionSetConfigOptionInput,
    result: SessionSetConfigOptionOutput,
    tier: 'act',
    policy: 'allow',
    keywords: ['model', 'mode', 'effort', 'configuration', 'switch'],
  },
  'session.savePlan': {
    id: 'session.savePlan',
    label: 'Save Written plan',
    icon: 'plan-mode',
    description:
      'Save a Written plan the person asked to keep as a new Markdown file under .argo/plans in the Session Checkout. Never for a Todo list: run session.setTodos.',
    params: SessionSavePlanInput,
    result: SessionSavePlanOutput,
    // An Agent that calls it asks the person first: a checklist saved here was committed with the work (ADR-0053).
    tier: 'confirm',
    policy: 'ask',
    keywords: ['written plan', 'markdown', 'file'],
  },
  ...sessionAgentOperations,
  ...sessionRestartOperations,
  'session.rename': {
    id: 'session.rename',
    label: 'Rename Session',
    icon: 'rename',
    description:
      'Set the title shown for a Session in the Sessions list and Feed.',
    params: SessionRenameParams.extend({ server: ServerTarget }),
    result: SessionRenameOutput,
    tier: 'act',
    policy: 'allow',
    keywords: ['title', 'name'],
  },
} as const satisfies Record<string, OperationDefinition>;
