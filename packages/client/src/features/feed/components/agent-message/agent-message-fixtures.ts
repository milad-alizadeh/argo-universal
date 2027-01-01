import {
  recordedAgentMessage,
  streamingAgentMessage,
} from '../../../../lib/product/feed-message.mocks';
import {
  storyMissingImageUrl,
  storyPaths,
  storyServerImageUrl,
  storyWebImageUrl,
} from '../feed-media/feed-media.mocks';
import type { AgentMessageProps } from './agent-message';

const markdownAnswer = 'markdown-answer';

export const answeredMessage = {
  row: recordedAgentMessage('agent-1', markdownAnswer),
} satisfies AgentMessageProps;

export const streamingMessage = {
  row: streamingAgentMessage('agent-2', markdownAnswer),
  streaming: true,
} satisfies AgentMessageProps;

const chartData = {
  kind: 'line',
  label: 'Weekly deliveries',
  series: [
    {
      name: 'Delivered',
      tone: 'info',
      points: [
        { x: 1, y: 12 },
        { x: 2, y: 19 },
        { x: 3, y: 26 },
      ],
    },
  ],
};

const openChart =
  'Here are the deliveries by week.\n\n```chart\n' + JSON.stringify(chartData);

function chartMessage(text: string, streaming = false): AgentMessageProps {
  return {
    row: { ...answeredMessage.row, content: [{ type: 'text', text }] },
    streaming,
  };
}

export const chartAnswer = chartMessage(openChart + '\n```');

export const streamingChart = chartMessage(openChart, true);

export const invalidChart = chartMessage('```chart\n{"kind":"histogram"}\n```');

const weeks = (values: number[]): { x: number; y: number }[] =>
  values.map((y, index) => ({ x: index + 1, y }));

const pullRequests = {
  kind: 'line',
  label: 'PRs opened and merged',
  subtitle: 'Per week, last 6 weeks',
  series: [
    {
      name: 'Opened',
      role: 'compare',
      points: weeks([14, 19, 17, 24, 22, 28]),
    },
    {
      name: 'Merged',
      role: 'subject',
      points: weeks([11, 15, 16, 20, 21, 25]),
    },
  ],
};

const ciRuns = {
  kind: 'bar',
  label: 'CI runs by result',
  subtitle: 'Per week, last 6 weeks',
  stacked: true,
  series: [
    { name: 'Passed', role: 'good', points: weeks([42, 46, 44, 60, 64, 71]) },
    { name: 'Flaky', role: 'risk', points: weeks([10, 9, 12, 3, 3, 0]) },
    { name: 'Failed', role: 'bad', points: weeks([10, 6, 8, 3, 0, 3]) },
  ],
};

const fence = (data: typeof pullRequests | typeof ciRuns): string =>
  '```chart\n' + JSON.stringify(data) + '\n```';

// A Chart whose series say what they are, so their colours follow.
export const rolesChart = chartMessage(
  `Merges kept up with new PRs, and the gap closed in week 6.\n\n${fence(pullRequests)}`,
);

// Two fences back to back share a row on a wide Feed and stack on a phone.
export const pairedCharts = chartMessage(
  `Throughput rose while CI got steadier. Both moved in week 4.\n\n${fence(pullRequests)}\n\n${fence(ciRuns)}`,
);

// An answer that names a screen recording and a screenshot on the Server Device, a video site's page and images on the web.
const mediaText = [
  `I recorded the checkout flow: \`${storyPaths.recording}\``,
  `The settings screen after the fix: ![Settings after the fix](${storyPaths.screenshot})`,
  'The talk I mentioned: https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  `From the docs: ![Release poster](${storyWebImageUrl}) and ![Throughput chart](${storyMissingImageUrl})`,
  `![Server fallback](${storyServerImageUrl})`,
].join('\n\n');

export const mediaAnswer = {
  row: {
    ...answeredMessage.row,
    content: [{ type: 'text', text: mediaText }],
  },
} satisfies AgentMessageProps;

export const imageAnswer = {
  row: {
    ...answeredMessage.row,
    content: [
      {
        type: 'text',
        text: [
          'Here are the screenshots.',
          '![Checkout](</Users/me/argo/A · Checkout.png>)',
          '[Settings](</Users/me/Desktop/Other · 2.png>)',
          '`/Users/me/Desktop/inline.png`',
          `![Outside the Checkout](${storyPaths.refused})`,
        ].join('\n\n'),
      },
    ],
  },
} satisfies AgentMessageProps;

// An answer with a pipe table: short columns beside a column of prose, wider than a phone.
const tableText = [
  'Here is where each workstream stands.\n',
  '| # | Workstream | Owner | PRs | What changed |',
  '| --- | --- | --- | ---: | --- |',
  '| 1 | Sessions & Schedules | Design | 3 | Merged the calendar view with the activity timeline so upcoming events and recent changes sit in one place. |',
  '| 2 | Search | Platform | 12 | Added date and status filters and kept the current results visible while the next page loads. |',
  '| 3 | Settings | Design | 1 | Moved notifications into their own page. |',
].join('\n');

export const tableAnswer = {
  row: {
    ...answeredMessage.row,
    content: [{ type: 'text', text: tableText }],
  },
} satisfies AgentMessageProps;

const shellBlock = (language: string, command: string): string =>
  `Run this to see where you are.\n\n\`\`\`${language}\n${command}\n\`\`\``;

function fenceMessage(text: string): AgentMessageProps {
  return { row: { ...answeredMessage.row, content: [{ type: 'text', text }] } };
}

// A command an Agent suggested, which the person may run with Play.
export const shellAnswer = fenceMessage(shellBlock('sh', 'git status'));

// Every line of a block runs, in order, as it would had the person typed it.
export const shellBlockAnswer = fenceMessage(
  shellBlock('bash', 'cd apps/server\npnpm test'),
);

// A fence of another language is code, with nothing to run.
export const codeAnswer = fenceMessage(
  shellBlock('ts', 'export const port = 3000;'),
);

// The Agent is still writing the command, so there is only half a command line to run.
export const streamingCommandAnswer = {
  row: {
    ...streamingMessage.row,
    content: [
      {
        type: 'text',
        text: 'Run this to see where you are.\n\n```sh\ngit stat',
      },
    ],
  },
  streaming: true,
} satisfies AgentMessageProps;
