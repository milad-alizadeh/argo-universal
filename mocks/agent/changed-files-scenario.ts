import type { ScriptedStep } from './scripted-types.ts';

// The terminal writes in the Session’s Checkout without supplying a patch to the App.
function editGreeting(id: string, greeting: string): ScriptedStep[] {
  return [
    {
      type: 'update',
      update: {
        sessionUpdate: 'tool_call',
        toolCallId: id,
        title: 'Edit greeting.txt',
        kind: 'edit',
        status: 'in_progress',
      },
    },
    {
      type: 'terminal',
      toolCallId: `write-${id}`,
      request: {
        command: '/bin/sh',
        args: ['-c', 'printf "%s\\n" "$1" > greeting.txt', 'sh', greeting],
      },
      completion: 'wait-for-exit',
    },
    {
      type: 'update',
      update: {
        sessionUpdate: 'tool_call_update',
        toolCallId: id,
        status: 'completed',
      },
    },
  ];
}

const waitForRelease = { type: 'wait-for-release' } satisfies ScriptedStep;

const waitForCancel = { type: 'wait-for-cancel' } satisfies ScriptedStep;

export const changedFilesSteps: ScriptedStep[] = [
  waitForRelease,
  ...editGreeting('greeting-edit', 'Hello Argo'),
  waitForCancel,
];

export const greetingEditGate = (edit: number): string =>
  `argo-test-continue-greeting-${edit}`;

function waitForGreetingEdit(edit: number): ScriptedStep {
  return {
    type: 'terminal',
    toolCallId: `wait-for-greeting-${edit}`,
    request: {
      command: '/bin/sh',
      args: [
        '-c',
        'while ! test -f "$(git rev-parse --git-common-dir)/$1"; do sleep 0.1; done',
        'sh',
        greetingEditGate(edit),
      ],
    },
    completion: 'wait-for-exit',
  };
}

export const successiveGreetingSteps: ScriptedStep[] = [
  waitForRelease,
  ...editGreeting('greeting-edit', 'Hello Argo'),
  waitForGreetingEdit(1),
  ...editGreeting('first-revision', 'Hello from the first revision'),
  waitForGreetingEdit(2),
  ...editGreeting('second-revision', 'Hello from the second revision'),
  {
    type: 'update',
    update: {
      sessionUpdate: 'agent_message_chunk',
      content: { type: 'text', text: 'Both greeting revisions are written.' },
    },
  },
  waitForCancel,
];

export const plannedEditSteps: ScriptedStep[] = [
  waitForRelease,
  {
    type: 'update',
    update: {
      sessionUpdate: 'plan',
      entries: [
        {
          content: 'Plan the greeting',
          priority: 'medium',
          status: 'in_progress',
        },
      ],
    },
  },
  waitForCancel,
];
