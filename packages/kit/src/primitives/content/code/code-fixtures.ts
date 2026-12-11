import type { CodeProps } from './code-props';

const sample =
  "// Responses must never be cached\nexport function noStore(res: Response) {\n  res.headers.set(CACHE, 'no-store');\n  return res;\n}";

const longSample = Array.from(
  { length: 30 },
  (_, index) =>
    `Line ${index + 1}: a long line of text that scrolls horizontally across the block.`,
).join('\n');

export const pathAndSyntaxCode = {
  code: sample,
  language: 'ts',
  path: 'src/http/middleware/no-store.ts',
} satisfies CodeProps;

export const noPathCode = {
  code: 'echo ready',
  language: 'sh',
} satisfies CodeProps;

export const noLanguageCode = { code: 'plain text' } satisfies CodeProps;

export const diffCode = {
  path: 'example.ts',
  diff: [
    {
      header: '@@ -1 +1 @@',
      lines: [
        { kind: 'removed', number: 1, text: 'const value = 1;' },
        { kind: 'added', number: 1, text: 'const value = 2;' },
      ],
    },
  ],
} satisfies CodeProps;

// Five lines, the most a diff shows before it folds, with every token kind the grammar colours.
export const swiftDiffCode = {
  path: 'example.swift',
  diff: [
    {
      header: '@@ -4,4 +4,5 @@',
      lines: [
        {
          kind: 'context',
          number: 4,
          text: '// Keeps at most a few items.',
        },
        {
          kind: 'context',
          number: 5,
          text: '@objc final class Example: Base {',
        },
        { kind: 'removed', number: 6, text: '  let MAX_ITEMS = 2' },
        { kind: 'added', number: 6, text: '  let MAX_ITEMS = 4' },
        {
          kind: 'added',
          number: 7,
          text: '  func start(_ item: Int) -> String { "item \\(item)" }',
        },
      ],
    },
  ],
} satisfies CodeProps;

export const kotlinDiffCode = {
  path: 'example.kt',
  diff: [
    {
      header: '@@ -4,4 +4,5 @@',
      lines: [
        {
          kind: 'context',
          number: 4,
          text: '// Keeps at most a few items.',
        },
        {
          kind: 'context',
          number: 5,
          text: '@Suppress("unused") class Example : Base() {',
        },
        { kind: 'removed', number: 6, text: '  private val MAX_ITEMS = 2' },
        { kind: 'added', number: 6, text: '  private val MAX_ITEMS = 4' },
        {
          kind: 'added',
          number: 7,
          text: '  fun start(item: Int): String = "item $item"',
        },
      ],
    },
  ],
} satisfies CodeProps;

export const longCode = { code: longSample } satisfies CodeProps;
