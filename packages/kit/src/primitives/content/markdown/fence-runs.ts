import type { Token, Tokens } from 'marked';
import type { KeyedToken } from './block-keys';
import type { MarkdownFencePairing } from './markdown-props';

export type BlockRun =
  | { kind: 'block'; block: KeyedToken }
  | { kind: 'row'; key: string; blocks: KeyedToken[] };

const isCode = (token: Token): token is Tokens.Code => token.type === 'code';

function pairable(
  { token }: KeyedToken,
  pairs: MarkdownFencePairing | undefined,
): boolean {
  return (
    pairs !== undefined &&
    isCode(token) &&
    pairs({ language: token.lang || undefined, raw: token.raw })
  );
}

function closeRun(run: KeyedToken[]): BlockRun[] {
  const [first] = run;

  if (!first) return [];

  return run.length === 1
    ? [{ kind: 'block', block: first }]
    : [{ kind: 'row', key: `row-${first.key}`, blocks: run }];
}

export function blockRuns(
  blocks: KeyedToken[],
  pairs: MarkdownFencePairing | undefined,
): BlockRun[] {
  const { runs, open } = blocks.reduce<{
    runs: BlockRun[];
    open: KeyedToken[];
  }>(
    (state, block) =>
      pairable(block, pairs)
        ? { runs: state.runs, open: [...state.open, block] }
        : {
            runs: [
              ...state.runs,
              ...closeRun(state.open),
              { kind: 'block', block },
            ],
            open: [],
          },
    { runs: [], open: [] },
  );

  return [...runs, ...closeRun(open)];
}
