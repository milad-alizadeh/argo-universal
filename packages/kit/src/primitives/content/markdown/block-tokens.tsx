import type { Token, Tokens } from 'marked';
import {
  type ComponentType,
  createContext,
  createElement,
  memo,
  type ReactElement,
  type ReactNode,
  useContext,
  useState,
} from 'react';
import { View } from 'react-native';
import { markdownBlockClassNames } from '#kit/markdown-marks';
import { cn } from '#kit/utils';
import { ArrivingMarker } from './arriving-marker';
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
import { ArrivalsContext } from './markdown-arrivals';
import { type BlockTokenProps, byType } from './markdown-tokens';
import { MarkdownFencePairing, MarkdownTone } from './markdown-tone';
import { TableToken } from './table-token';

interface ListItemProps {
  marker: string;
  ordered: boolean;
  // The marker column's width, wide enough for the list's longest number.
  markerWidth: string;
  tokens: Token[];
  streaming: boolean;
}

interface BlocksProps {
  tokens: Token[];
  streaming: boolean;
}

// How many lists hold this one: a nested list's bullet changes, as a browser's disc, circle and square do.
const ListDepth = createContext(0);

const bullets = ['•', '◦', '▪'] as const;

const bulletAt = (depth: number): string =>
  bullets[Math.min(depth, bullets.length - 1)] ?? '•';

const firstNumber = (list: Tokens.List): number =>
  typeof list.start === 'number' ? list.start : 1;

// Numbers are right-aligned in one column per list, so their dots line up and every item's text starts at one x.
function markerWidth(list: Tokens.List): string {
  if (!list.ordered) return 'min-w-5';

  const digits = String(firstNumber(list) + list.items.length - 1).length;

  if (digits <= 1) return 'min-w-5';

  return digits === 2 ? 'min-w-7' : 'min-w-10';
}

function listItems(
  list: Tokens.List,
  { streaming, depth }: { streaming: boolean; depth: number },
): (ListItemProps & { key: string })[] {
  const last = list.items.length - 1;
  const width = markerWidth(list);
  const start = firstNumber(list);

  return keyedTokens(list.items, () => 'item').map(({ token, key }, index) => ({
    key,
    marker: list.ordered ? `${start + index}.` : bulletAt(depth),
    ordered: list.ordered,
    markerWidth: width,
    tokens: token.tokens,
    streaming: streaming && index === last,
  }));
}

function ListMarker({
  ordered,
  width,
  children,
}: {
  ordered: boolean;
  width: string;
  children: string;
}): ReactElement {
  const tone = useContext(MarkdownTone);

  return (
    <ClampText
      role="body"
      tone={tone}
      className={cn(
        'font-sans text-right',
        width,
        ordered && 'font-semibold tabular-nums',
      )}
    >
      {children}
    </ClampText>
  );
}

function ListItem({
  marker,
  ordered,
  markerWidth: width,
  tokens,
  streaming,
}: ListItemProps): ReactElement {
  // Read once as the item mounts: an item that arrives while its message streams fades its marker in with its words.
  const [arriving] = useState(useContext(ArrivalsContext).began);

  return (
    <View className="flex-row w-full gap-1.5">
      <ArrivingMarker arriving={arriving}>
        <ListMarker ordered={ordered} width={width}>
          {marker}
        </ListMarker>
      </ArrivingMarker>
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
  const depth = useContext(ListDepth);

  return (
    <View
      className={
        token.loose ? 'gap-paragraph wide-type:gap-paragraph-wide' : 'gap-1'
      }
    >
      <ListDepth value={depth + 1}>
        {listItems(token, { streaming, depth }).map(({ key, ...item }) => (
          <ListItem key={key} {...item} />
        ))}
      </ListDepth>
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
