import type { ContentBlock, ImageContent } from '@repo/contracts';
import { withOccurrenceKeys } from '@repo/kit/occurrence-keys';
import { ResourceCode as FeedCodeBlock } from '@repo/kit/primitives/content/code';
import { resourceIcon, resourceName } from '@repo/kit/primitives/content/code';
import {
  Markdown,
  type MarkdownProps,
} from '@repo/kit/primitives/content/markdown';
import { Grid } from '@repo/kit/primitives/layout/grid';
import { useWide } from '@repo/kit/use-wide/use-wide';
import type * as React from 'react';
import { useMemo } from 'react';
import { View } from 'react-native';
import {
  type FeedImageSource,
  type FeedMediaSource,
  feedMediaKey,
  mediaInText,
  mediaOfLink,
  uniqueMedia,
} from '../../view/feed-media-links';
import { imageKeyAt } from '../../view/keyed-image';
import { FeedDisclosure } from '../feed-disclosure';
import { FeedImage } from '../feed-image';
import { FeedMediaImage } from '../feed-media/feed-media-image';
import { FeedMediaList } from '../feed-media/feed-media-list';
import { UnsupportedFeedContent } from '../feed-notice/feed-notice';

type ResourceLinkBlock = Extract<ContentBlock, { type: 'resource_link' }>;

type NonTextBlock = Exclude<ContentBlock, { type: 'text' | 'resource_link' }>;

interface ResourceReferenceProps {
  name: string;
  uri: string;
  description?: string;
  text?: string;
}

// The resource's own uri names the file, so its extension colours the text the same way a fence's tag does.
function ResourceCode(props: {
  uri: string;
  text?: string;
  description?: string;
}): React.JSX.Element {
  return (
    <FeedCodeBlock
      uri={props.uri}
      code={props.text}
      description={props.description}
      language={props.uri}
    />
  );
}

// A supplied resource: its name heads the disclosure; open, a code block shows its URI and its text or description.
function ResourceReference({
  name,
  uri,
  description,
  text,
}: ResourceReferenceProps): React.JSX.Element {
  return (
    <FeedDisclosure label={name} icon={resourceIcon(uri)}>
      <ResourceCode uri={uri} text={text} description={description} />
    </FeedDisclosure>
  );
}

// A video or an image draws as itself; any other file as a reference to open.
function ResourceLinkContent({
  block,
}: {
  block: ResourceLinkBlock;
}): React.JSX.Element {
  const media = mediaOfLink(block);

  return media ? (
    <FeedMediaList sources={[media]} />
  ) : (
    <ResourceReference
      name={block.title ?? block.name}
      uri={block.uri}
      description={block.description}
    />
  );
}

// The videos and images a finished text names, under it; a text still arriving names none yet.
function TextMedia({
  text,
  streaming,
  rowId,
  gatherImages,
}: {
  text: string;
  streaming: boolean;
  rowId?: string;
  gatherImages?: boolean;
}): React.JSX.Element | null {
  const sources = useMemo(
    () => (streaming ? [] : mediaInText(text)),
    [text, streaming],
  );

  return (
    <FeedMediaList
      sources={
        gatherImages ? sources.filter((source) => !isImage(source)) : sources
      }
      rowId={rowId}
    />
  );
}

function FeedNonTextContent({
  block,
  imageKey,
}: {
  block: NonTextBlock;
  imageKey?: string;
}): React.JSX.Element {
  if (block.type === 'resource') {
    const { uri, text } = block.resource;

    return <ResourceReference name={resourceName(uri)} uri={uri} text={text} />;
  }

  if (block.type === 'unsupported')
    return <UnsupportedFeedContent block={block} />;

  return <FeedImage image={block} imageKey={imageKey} />;
}

interface TextDrawing {
  streaming: boolean;
  messageImageRowId?: string;
  gatherImages?: boolean;
  renderFence?: MarkdownProps['renderFence'];
  pairsFence?: MarkdownProps['pairsFence'];
  // Words a Conversation is still saying draw in the muted colour; nothing else about the text changes.
  tone?: 'muted';
}

interface FeedContentBlockProps extends TextDrawing {
  block: ContentBlock;
  // Where the Feed holds the block, when it is an image of a row the Feed lists.
  imageKey?: string;
}

const isImage = (source: FeedMediaSource): source is FeedImageSource =>
  source.kind === 'local-image' || source.kind === 'web-image';

const markdown = (
  text: string,
  {
    streaming,
    tone,
    renderFence,
    pairsFence,
    messageImageRowId,
    gatherImages,
  }: TextDrawing,
): React.JSX.Element => (
  <>
    <Markdown
      text={text}
      streaming={streaming}
      selectable
      tone={tone}
      renderFence={renderFence}
      pairsFence={pairsFence}
    />
    <TextMedia
      text={text}
      streaming={streaming}
      rowId={messageImageRowId}
      gatherImages={gatherImages}
    />
  </>
);

function FeedContentBlock({
  block,
  imageKey,
  ...drawing
}: FeedContentBlockProps): React.JSX.Element {
  if (block.type === 'text') return markdown(block.text, drawing);

  if (drawing.gatherImages && block.type === 'image') return null;

  if (drawing.gatherImages && block.type === 'resource_link') {
    const media = mediaOfLink(block);
    if (media && isImage(media)) return null;
  }

  return block.type === 'resource_link' ? (
    <ResourceLinkContent block={block} />
  ) : (
    <FeedNonTextContent block={block} imageKey={imageKey} />
  );
}

const blockType = (block: ContentBlock): ContentBlock['type'] => block.type;

interface KeyedBlocks {
  content: readonly ContentBlock[];
  streaming: boolean;
  rowId?: string;
}

// Each block with its key; only the last block streams, and a listed row's blocks carry their place in it.
const keyedBlocks = ({
  content,
  streaming,
  rowId,
}: KeyedBlocks): ({ key: string } & Omit<
  FeedContentBlockProps,
  'tone' | 'renderFence' | 'pairsFence' | 'messageImageRowId' | 'gatherImages'
>)[] =>
  withOccurrenceKeys(content, blockType).map(({ item, key }, index) => ({
    key,
    block: item,
    streaming: streaming && index === content.length - 1,
    imageKey: rowId === undefined ? undefined : imageKeyAt(rowId, index),
  }));

interface FeedContentProps {
  content: readonly ContentBlock[];
  streaming?: boolean;
  renderFence?: MarkdownProps['renderFence'];
  pairsFence?: MarkdownProps['pairsFence'];
  tone?: 'muted';
  messageImageRowId?: string;
  // The row the blocks belong to, so its images open among the Feed's other images.
  rowId?: string;
}

export function FeedContent({
  content,
  streaming = false,
  renderFence,
  pairsFence,
  tone,
  rowId,
  messageImageRowId,
}: FeedContentProps): React.JSX.Element {
  const wide = useWide();
  const compactMessage = wide ? undefined : messageImageRowId;

  return (
    <View className="gap-2.5">
      {keyedBlocks({ content, streaming, rowId }).map(({ key, ...block }) => (
        <FeedContentBlock
          key={key}
          {...block}
          tone={tone}
          renderFence={renderFence}
          pairsFence={pairsFence}
          messageImageRowId={messageImageRowId}
          gatherImages={compactMessage !== undefined}
        />
      ))}
      {compactMessage && (
        <MessageImageGrid content={content} rowId={compactMessage} />
      )}
    </View>
  );
}

interface MessageImageGridProps {
  content: readonly ContentBlock[];
  rowId: string;
}

function messageImageSources(block: ContentBlock): FeedImageSource[] {
  if (block.type === 'text') return mediaInText(block.text).filter(isImage);
  if (block.type !== 'resource_link') return [];
  const source = mediaOfLink(block);

  return source && isImage(source) ? [source] : [];
}

type GridImage = { key: string } & (
  | { image: ImageContent }
  | { source: FeedImageSource }
);

function gridImages(
  content: readonly ContentBlock[],
  rowId: string,
): GridImage[] {
  const sources = content.map(messageImageSources);
  const named = new Map(
    uniqueMedia(sources.flat())
      .filter(isImage)
      .map((source) => [feedMediaKey(source), source]),
  );

  return content.flatMap((block, index): GridImage[] => {
    if (block.type === 'image')
      return [{ key: imageKeyAt(rowId, index), image: block }];

    return (sources[index] ?? []).flatMap((image): GridImage[] => {
      const key = feedMediaKey(image);
      const source = named.get(key);
      named.delete(key);

      return source ? [{ key, source }] : [];
    });
  });
}

// Named images and attached images share one two-column Grid under the message.
function MessageImageGrid({
  content,
  rowId,
}: MessageImageGridProps): React.JSX.Element | null {
  const images = useMemo(() => gridImages(content, rowId), [content, rowId]);
  if (!images.length) return null;
  const inGrid = images.length > 1;
  const items = images.map((item) =>
    'image' in item ? (
      <FeedImage
        key={item.key}
        image={item.image}
        imageKey={item.key}
        size={inGrid ? 'grid' : 'feed'}
      />
    ) : (
      <FeedMediaImage
        key={item.key}
        source={item.source}
        rowId={rowId}
        inGrid={inGrid}
      />
    ),
  );

  return inGrid ? (
    <Grid columns={2} gap={2}>
      {items}
    </Grid>
  ) : (
    <>{items}</>
  );
}
