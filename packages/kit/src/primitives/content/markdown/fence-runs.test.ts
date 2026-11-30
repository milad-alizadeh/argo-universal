import { expect, it } from 'vitest';
import { lexMarkdown } from '#kit/lex-markdown';
import { keyedBlocks } from './block-keys';
import { blockRuns } from './fence-runs';

const pairsChart = ({ language }: { language?: string }): boolean =>
  language === 'chart';

const runKinds = (text: string): string[] =>
  blockRuns(keyedBlocks(lexMarkdown(text)), pairsChart).map((run) =>
    run.kind === 'row' ? `row:${run.blocks.length}` : run.block.token.type,
  );

const fence = (language: string): string => `\`\`\`${language}\n{}\n\`\`\``;

it('pairs fences sent back to back', () => {
  expect(runKinds(`Intro\n\n${fence('chart')}\n\n${fence('chart')}`)).toEqual([
    'paragraph',
    'row:2',
  ]);
});

it('leaves a lone fence as it was', () => {
  expect(runKinds(`${fence('chart')}\n\nOutro`)).toEqual(['code', 'paragraph']);
});

it('breaks a row at any block between the fences', () => {
  expect(runKinds(`${fence('chart')}\n\nAnd\n\n${fence('chart')}`)).toEqual([
    'code',
    'paragraph',
    'code',
  ]);
});

it('never pairs a fence the reader does not accept', () => {
  expect(runKinds(`${fence('ts')}\n\n${fence('ts')}`)).toEqual([
    'code',
    'code',
  ]);
});

const refused = ({ raw }: { raw: string }): boolean => !raw.includes('{}');

it('leaves a fence the reader refuses out of the row', () => {
  const kinds = blockRuns(
    keyedBlocks(lexMarkdown(`${fence('chart')}\n\n${fence('chart')}`)),
    refused,
  ).map((run) => run.kind);

  expect(kinds).toEqual(['block', 'block']);
});
