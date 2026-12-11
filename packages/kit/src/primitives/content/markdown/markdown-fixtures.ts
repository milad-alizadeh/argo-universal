import type { MarkdownProps } from './markdown-props';

export const headingsMarkdown = {
  text: '# Overview\n\nA short introduction.\n\n## Details\n\nMore information.\n\n### Notes',
} satisfies MarkdownProps;

export const listsMarkdown = {
  text: 'A paragraph.\n\n3. Third item\n4. Fourth item\n   - Nested item',
} satisfies MarkdownProps;

export const inlineMarkdown = {
  text: '**Bold**, *italic*, ~~removed~~, `value`, and [a page](https://example.com).',
} satisfies MarkdownProps;

export const quoteAndBreakMarkdown = {
  text: '> A quoted note.\n\n---\n\nThe next paragraph.',
} satisfies MarkdownProps;

export const codeMarkdown = {
  text: '```ts\nconst value = 42;\n```',
} satisfies MarkdownProps;

export const tableMarkdown = {
  text: '| Name | Value |\n| --- | --- |\n| Size | Small |',
} satisfies MarkdownProps;

export const proseTableMarkdown = {
  text: `| # | Workstream | Features / fixes | What changed |
| --- | --- | ---: | --- |
| 1 | Sessions & Schedules | 1 / 1 | **Merged** the calendar view with the activity timeline so people can see upcoming events and recent changes in one place. |
| 2 | Search | 2 / 0 | Added filters for date and status and kept the current results visible while the next page loads. |`,
} satisfies MarkdownProps;

export const longToolName =
  'mcp__claude_ai_Datadog__manage_datadog_error_tracking_issue_comments';

export const longCellTableMarkdown = {
  text: `| Tool | Server | Tokens |\n| --- | --- | --- |\n| \`${longToolName}\` | claude.ai Datadog | 412 |\n| mcp__claude_ai_Slack__slack_search_public_and_private | claude.ai Slack | 388 |`,
  selectable: true,
} satisfies MarkdownProps;

export const streamingMarkdown = {
  text: 'Text arriving',
  streaming: true,
} satisfies MarkdownProps;

export const arrivingMarkdown = {
  text: 'The first paragraph of an answer arrives a few words at a time, with **a phrase in bold** and `some code` partway through it.\n\nA second paragraph starts once the first has ended, and it grows the same way until the answer is whole.\n\n- A first point in a list\n- A second point in a list',
} satisfies MarkdownProps;

export const startingParagraphMarkdown = {
  text: 'A paragraph is already on screen.\n\n *',
  streaming: true,
} satisfies MarkdownProps;

const placeholderSentences = [
  'A short line of placeholder text that fits on one row.',
  'A longer line of placeholder text that runs on far enough to wrap onto a second row at most widths of the column.',
  'Another short line.',
];

// Twelve numbered items, so the numbers cross from one digit to two.
export const numberedListMarkdown = {
  text: Array.from(
    { length: 12 },
    (_, index) =>
      `${index + 1}. ${placeholderSentences[index % placeholderSentences.length]}`,
  ).join('\n'),
} satisfies MarkdownProps;

export const nestedListMarkdown = {
  text: '- A first point\n- A second point with points under it\n  - A nested point\n  - Another nested point\n    - A point nested twice\n- A third point\n\n1. A first step\n2. A second step\n   - A detail of the second step\n3. A third step',
} satisfies MarkdownProps;

// A long numbered answer, as an Agent writes one.
export const arrivingListMarkdown = {
  text: `Here is the list you asked for:\n\n${Array.from(
    { length: 32 },
    (_, index) =>
      `${index + 1}. ${placeholderSentences[index % placeholderSentences.length]}`,
  ).join('\n')}`,
} satisfies MarkdownProps;
