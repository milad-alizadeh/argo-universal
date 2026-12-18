import { permissionOptions, type SessionUpdate } from '@repo/contracts';
import { operationFeedRowId } from '@repo/contracts/operations';
import { subagentItemOf } from '../../../../../mocks/subagent-rows.mocks';
import {
  recordedAgentMessage,
  recordedFeedMock,
  recordedUserMessage,
} from '../../../../lib/product/feed-message.mocks';
import { call } from '../../view/feed-row-facts.mocks';
import { toFeedView } from '../../view/to-feed-view';
import {
  commandBurst,
  longCommand,
  runningCommandTranscript,
  awaitingApprovalCommand,
} from '../command-transcript/command-transcript-fixtures';
import { pages } from '../open-image-fixtures';
import { startedSessionFixtures } from '../started-sessions/started-session-rows-fixtures';
import type { FeedProps } from './feed';
import { longSnapshot } from './feed.mocks';
import { feedArgs } from './paged-feed.mocks';

export const loadingEarlier = {
  ...feedArgs,
  items: feedArgs.items.filter(
    (item) => item.type === 'row' && item.row.sessionUpdate === 'agent_message',
  ),
  opensAtStart: true,
  loadingOlder: true,
} satisfies FeedProps;

// The Long Feed's Tool call groups on their own, so their headers stand one under another.
export const toolCalls = {
  ...feedArgs,
  items: feedArgs.items.filter((item) => item.type === 'group'),
} satisfies FeedProps;

export const subagentActions = {
  ...feedArgs,
  items: [
    subagentItemOf('started'),
    subagentItemOf('messaged'),
    subagentItemOf('replied'),
  ],
} satisfies FeedProps;

const { snapshot } = recordedFeedMock('agent-1', 'markdown-answer');

const prompt = recordedUserMessage('agent-1', 'image-prompt');

export const messageWithThreeImages = {
  ...feedArgs,
  items: toFeedView(
    [
      {
        ...prompt,
        content: pages.pages.images.flatMap((page) =>
          'image' in page ? [page.image] : [],
        ),
      },
    ],
    snapshot,
  ).items,
  imageUrl: pages.pages.imageUrl,
} satisfies FeedProps;

interface Said {
  id: string;
  position: number;
  text: string;
}

// A recorded message saying other words, in the Turn that starts the Sessions.
const said = <Row extends { id: string; content: unknown }>(
  row: Row,
  { id, position, text }: Said,
): Row => ({
  ...row,
  id,
  position,
  turnId: startTurn,
  content: [{ type: 'text', text }],
});

const startTurn = 'start-turn';

const startPrompt = recordedUserMessage('agent-2', 'edit-and-command');

const reply = recordedAgentMessage('agent-2', 'edit-and-command');

// The Engine's rows for the Agent's four `session.new` calls, each naming the Session it started.
const startRows = startedSessionFixtures.map(({ session }, n): SessionUpdate =>
  call({
    id: operationFeedRowId(`start-${n}`),
    toolCallId: `start-${n}`,
    turnId: startTurn,
    position: 3 + n,
    name: 'session.new',
    title: 'Start Session',
    kind: 'other',
    state: 'settled',
    status: 'completed',
    rawInput: { prompt: [{ type: 'text', text: session.title }] },
    rawOutput: { sessionId: session.sessionId },
  }),
);

// The Agent splits a request across four Sessions, between its two messages.
export const startedSessions = {
  ...feedArgs,
  items: toFeedView(
    [
      said(startPrompt, {
        id: 'prompt',
        position: 1,
        text: 'Split the Feed fixes into Sessions',
      }),
      said(reply, {
        id: 'before',
        position: 2,
        text: 'Started four Sessions, one per fix.',
      }),
      ...startRows,
      said(reply, {
        id: 'after',
        position: 9,
        text: 'I’ll report back as each one lands.',
      }),
    ],
    longSnapshot,
  ).items,
} satisfies FeedProps;

const cursorTurn = 'cursor-turn';

const cursorTexts = [
  "I'll read the previous session's history and the repo's `AGENTS.md` first.",
  'The previous session already committed a 246-line audit doc. Let me check the PR it opened.',
  [
    'The audit is finished. I pushed it to the existing [pull request](https://github.com/milad-alizadeh/argo-universal/pull/3302) and updated its description.',
    '**What was already done.** The previous session had committed `docs/research/reanimated-css-motion.md` and opened that pull request, with CI green.',
    '**Writing the styles out changed three recommendations:**',
    "- **The Frame's sliding parts stay on shared values.**\n- **The Android sheet's page slide moves to CSS keyframes.**\n- **The fader fill becomes a clipped, translated view.**",
  ].join('\n\n'),
];

const cursorCalls = [
  { title: 'Read AGENTS.md', kind: 'read' },
  { title: '`gh pr view 3302 --json state`', kind: 'execute' },
] as const;

const cursorCall = (n: number, position: number): SessionUpdate[] => {
  const toolCall = cursorCalls[n];

  if (!toolCall) return [];

  return [
    call({
      ...toolCall,
      id: `cursor-call-${n}`,
      toolCallId: `cursor-call-${n}`,
      turnId: cursorTurn,
      position,
      state: 'settled',
      status: 'completed',
    }),
  ];
};

// A Cursor Agent's Turn: each text it sends is its own Agent message, between the Tool calls that separate them.
export const cursorTurnSteps = {
  ...feedArgs,
  items: toFeedView(
    [
      {
        ...said(startPrompt, {
          id: 'cursor-prompt',
          position: 1,
          text: 'Finish the Reanimated CSS audit',
        }),
        turnId: cursorTurn,
      },
      ...cursorTexts.flatMap((text, n) => {
        const position = 2 + n * 2;

        return [
          {
            ...said(reply, { id: `cursor-text-${n}`, position, text }),
            turnId: cursorTurn,
          },
          ...cursorCall(n, position + 1),
        ];
      }),
    ],
    longSnapshot,
  ).items,
} satisfies FeedProps;

const script =
  "cd tools; python3 - <<'PY'\nimport json\nprint(json.dumps({'count': 42}))\nPY";

const wrapped = `/bin/zsh -lc "${script}"`;

const [sample] = commandBurst.calls;

if (!sample) throw new Error('Recorded catalog needs a command');

const example = {
  ...sample,
  row: {
    ...sample.row,
    title: script,
    name: 'execute',
    rawInput: {
      server: 'local',
      tool: 'execute',
      arguments: { command: wrapped },
    },
    rawOutput: { stdout: 'Ready' },
    content: [
      {
        type: 'terminal' as const,
        command: wrapped,
        output: '{"count": 42}\n\x1b[32mReady\x1b[0m',
      },
    ],
  },
};

const calls = [
  example,
  ...longCommand.calls,
  ...commandBurst.calls.slice(1, 8),
  ...runningCommandTranscript.calls,
  ...awaitingApprovalCommand.calls,
];

const [approval] = awaitingApprovalCommand.calls;

if (!approval) throw new Error('Need an approval command');

const pendingSnapshot = {
  ...longSnapshot,
  pendingPermission: {
    requestId: 'permission',
    toolCallId: approval.row.toolCallId,
    title: 'Allow command?',
    options: permissionOptions,
  },
};

export function shellItems(chunk = ''): FeedProps['items'] {
  const rows = calls.map(({ row }, position) => ({
    ...row,
    position,
    turnId: 'shell-turn',
    _meta: row.title.startsWith('cat package.json')
      ? {
          argo: {
            commandActions: [
              {
                type: 'read' as const,
                command: row.title,
                path: 'package.json',
              },
            ],
          },
        }
      : row._meta,
    content: row.content.map((block) =>
      block.type === 'terminal' && row.status === 'in_progress'
        ? { ...block, output: block.output + chunk }
        : block,
    ),
  }));

  return toFeedView(rows, pendingSnapshot).items;
}

export const shellCalls = {
  ...feedArgs,
  items: shellItems(),
  now: runningCommandTranscript.now,
} satisfies FeedProps;

export function completingShell(stage: number): FeedProps['items'] {
  const [running] = runningCommandTranscript.calls;

  if (!running) throw new Error('Need a running Shell');
  const row = running.row;

  const finished = {
    ...row,
    status: 'completed' as const,
    state: 'settled' as const,
  };

  const rows = stage === 0 ? [row] : [finished];

  if (stage === 2)
    rows.push({
      ...example.row,
      turnId: row.turnId,
      position: row.position + 1,
    });

  return toFeedView(rows, longSnapshot).items;
}
