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

// An ordered item's number, as `3.`, in a column wide enough for its list's longest; or a bullet for how many lists hold its own.
type ListMarking =
  | { kind: 'number'; text: string; width: string }
  | { kind: 'bullet'; depth: number };

interface ListItemProps {
  marking: ListMarking;
  tokens: Token[];
  streaming: boolean;
}

interface BlocksProps {
  tokens: Token[];
  streaming: boolean;
}

const ListDepth = createContext(0);

// A browser's disc, circle and square, by how deep the list is. Drawn as shapes, they are one size on every platform.
const bulletsByDepth = [
  'rounded-full',
  'rounded-full border bg-transparent',
  'rounded-none',
] as const;

const bulletAt = (depth: number): string =>
  bulletsByDepth[Math.min(depth, bulletsByDepth.length - 1)] ?? 'rounded-full';

const firstNumber = (list: Tokens.List): number =>
  typeof list.start === 'number' ? list.start : 1;

// Numbers are right-aligned in one column per list, so their dots line up and every item's text starts at one x.
function numberWidth(list: Tokens.List): string {
  const digits = String(firstNumber(list) + list.items.length - 1).length;

  if (digits <= 1) return 'min-w-5';

  return digits === 2 ? 'min-w-7' : 'min-w-10';
}

function listItems(
  list: Tokens.List,
  { streaming, depth }: { streaming: boolean; depth: number },
): (ListItemProps & { key: string })[] {
  const last = list.items.length - 1;
  const width = numberWidth(list);
  const start = firstNumber(list);

  const marking = (index: number): ListMarking =>
    list.ordered
      ? { kind: 'number', text: `${start + index}.`, width }
      : { kind: 'bullet', depth };

  return keyedTokens(list.items, () => 'item').map(({ token, key }, index) => ({
    key,
    marking: marking(index),
    tokens: token.tokens,
    streaming: streaming && index === last,
  }));
}

function NumberMarker({
  width,
  children,
}: {
  width: string;
  children: string;
}): ReactElement {
  return (
    <ClampText
      role="body"
      tone={useContext(MarkdownTone)}
      className={cn('font-sans font-semibold tabular-nums text-right', width)}
    >
      {children}
    </ClampText>
  );
}

// A bullet centred on the item's first line: an empty line of body text sets the height it centres in.
function BulletMarker({ depth }: { depth: number }): ReactElement {
  const tone = useContext(MarkdownTone);

  const ink =
    tone === 'muted'
      ? 'bg-muted-foreground border-muted-foreground'
      : 'bg-foreground border-foreground';

  return (
    <View className="min-w-5">
      <ClampText role="body" tone={tone} aria-hidden>
        {'\u200B'}
      </ClampText>
      <View className="absolute inset-0 items-end justify-center">
        <View className={cn('size-1.5', ink, bulletAt(depth))} />
      </View>
    </View>
  );
}

// Read once as the item mounts: an item that arrives while its message streams fades its marker in with its words.
function useArrivedWhileStreaming(): boolean {
  const { began } = useContext(ArrivalsContext);

  return useState(() => began())[0];
}

function ListItem({ marking, tokens, streaming }: ListItemProps): ReactElement {
  const arriving = useArrivedWhileStreaming();

  return (
    <View className="flex-row w-full gap-1.5">
      <ArrivingMarker arriving={arriving}>
        {marking.kind === 'number' ? (
          <NumberMarker width={marking.width}>{marking.text}</NumberMarker>
        ) : (
          <BulletMarker depth={marking.depth} />
        )}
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
