import type { Token, Tokens } from 'marked';
import {
  type ComponentType,
  createElement,
  memo,
  type ReactElement,
  type ReactNode,
  useContext,
} from 'react';
import { View } from 'react-native';
import { markdownBlockClassNames } from '#kit/markdown-marks';
import { cn } from '#kit/utils';
import { type KeyedToken, keyedBlocks, keyedTokens } from './block-keys';
import { ClampText } from './clamp-text';
import { FenceRow } from './fence-row';
import { blockRuns } from './fence-runs';
import {
  CodeToken,
  DefToken,
  HeadingToken,
  HrToken,
  HtmlToken,
  OtherToken,
  ParagraphToken,
  TextToken,
} from './leaf-block-tokens';
import { type BlockTokenProps, byType } from './markdown-tokens';
import { MarkdownFencePairing, MarkdownTone } from './markdown-tone';
import { TableToken } from './table-token';

interface ListItemProps {
  marker: string;
  tokens: Token[];
  streaming: boolean;
}

interface BlocksProps {
  tokens: Token[];
  streaming: boolean;
}

function listMarker(list: Tokens.List, index: number): string {
  const start = typeof list.start === 'number' ? list.start : 1;

  return list.ordered ? `${start + index}.` : '•';
}

function listItems(
  list: Tokens.List,
  streaming: boolean,
): (ListItemProps & { key: string })[] {
  const last = list.items.length - 1;

  return keyedTokens(list.items, () => 'item').map(({ token, key }, index) => ({
    key,
    marker: listMarker(list, index),
    tokens: token.tokens,
    streaming: streaming && index === last,
  }));
}

function ListMarker({ children }: { children: string }): ReactElement {
  const tone = useContext(MarkdownTone);

  return (
    <ClampText
      role="body"
      tone={tone}
      className="min-w-4 shrink-0 font-sans text-muted-foreground"
    >
      {children}
    </ClampText>
  );
}

function ListItem({ marker, tokens, streaming }: ListItemProps): ReactElement {
  return (
    <View className="flex-row w-full gap-2">
      <ListMarker>{marker}</ListMarker>
      <View className="min-w-0 shrink grow gap-1">
        <Blocks tokens={tokens} streaming={streaming} />
      </View>
    </View>
  );
}

function ListToken({
  token,
  streaming,
}: BlockTokenProps<Tokens.List>): ReactElement {
  return (
    <View className="gap-1">
      {listItems(token, streaming).map(({ key, ...item }) => (
        <ListItem key={key} {...item} />
      ))}
    </View>
  );
}

function BlockquoteToken({
  token,
  streaming,
}: BlockTokenProps<Tokens.Blockquote>): ReactElement {
  return (
    <View className={cn('gap-2.5', markdownBlockClassNames.quote)}>
      <Blocks tokens={token.tokens} streaming={streaming} />
    </View>
  );
}

const blockTokens = new Map<string, ComponentType<BlockTokenProps>>([
  byType('heading', HeadingToken),
  byType('paragraph', ParagraphToken),
  byType('text', TextToken),
  byType('html', HtmlToken),
  byType('def', DefToken),
  byType('hr', HrToken),
  byType('list', ListToken),
  byType('code', CodeToken),
  byType('table', TableToken),
  byType('blockquote', BlockquoteToken),
]);

const Block = memo(function Block({
  token,
  streaming,
}: BlockTokenProps): ReactElement {
  return createElement(blockTokens.get(token.type) ?? OtherToken, {
    token,
    streaming,
  });
});

export function Blocks({ tokens, streaming }: BlocksProps): ReactNode[] {
  const pairs = useContext(MarkdownFencePairing);
  const blocks = keyedBlocks(tokens);
  const lastKey = blocks.at(-1)?.key;

  const draw = ({ token, key }: KeyedToken): ReactNode => (
    <Block key={key} token={token} streaming={streaming && key === lastKey} />
  );

  return blockRuns(blocks, pairs).map((run) =>
    run.kind === 'block' ? (
      draw(run.block)
    ) : (
      <FenceRow
        key={run.key}
        cells={run.blocks.map((block) => ({
          key: block.key,
          node: draw(block),
        }))}
      />
    ),
  );
}
