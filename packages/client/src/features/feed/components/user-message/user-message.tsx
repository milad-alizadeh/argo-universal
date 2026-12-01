import type {
  ContentBlock,
  UserMessage as UserMessageRow,
  PersonTranscript,
  PromptMessage,
} from '@repo/contracts';
import { Text } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { memo, useMemo } from 'react';
import { View } from 'react-native';
import type { ImageUrl } from '../../hooks/use-blob-uri';
import {
  type FeedMediaSource,
  mediaInText,
  mediaOfLink,
  uniqueMedia,
} from '../../view/feed-media-links';
import { contentImages, type KeyedImage } from '../../view/keyed-image';
import { FeedImage } from '../feed-image';
import { FeedMediaList } from '../feed-media/feed-media-list';
import { type Reference, ReferenceChips } from './reference-chips';
import { UserMessageBubble } from './user-message-bubble';

export interface UserMessageProps {
  row: UserMessageRow | PromptMessage | PersonTranscript;
  // Where the App loads a stored image from.
  imageUrl: ImageUrl;
  // The words are still being said, so they are drawn as a partial.
  partial?: boolean;
}

interface MessageParts {
  text: string;
  images: KeyedImage[];
  // The videos and images the message attaches or names, drawn as themselves rather than as references.
  media: FeedMediaSource[];
  references: Reference[];
}

const isReference = (block: ContentBlock): block is Reference =>
  (block.type === 'resource_link' && !mediaOfLink(block)) ||
  block.type === 'resource';

function messageParts(
  { id, content }: UserMessageProps['row'],
  partial: boolean,
): MessageParts {
  const text = content
    .flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join('\n\n');

  const linked = content.flatMap((block) => {
    const media = block.type === 'resource_link' && mediaOfLink(block);

    return media ? [media] : [];
  });

  return {
    text,
    images: contentImages(id, content),
    media: uniqueMedia([...linked, ...(partial ? [] : mediaInText(text))]),
    references: content.filter(isReference),
  };
}

function MessageImages({
  images,
  imageUrl,
}: Pick<MessageParts, 'images'> &
  Pick<UserMessageProps, 'imageUrl'>): React.JSX.Element | null {
  if (images.length === 0) return null;

  return (
    <View className="max-w-full flex-row flex-wrap justify-end gap-1.5">
      {images.map(({ key, image }) => (
        <FeedImage key={key} image={image} imageKey={key} imageUrl={imageUrl} />
      ))}
    </View>
  );
}

// A stored Prompt, or what the person said on a Conversation, uses the existing bubble, with its sender when another Session or Plugin sent it.
export const UserMessage = memo(function UserMessage({
  row,
  imageUrl,
  partial = false,
}: UserMessageProps) {
  const { text, images, media, references } = useMemo(
    () => messageParts(row, partial),
    [row, partial],
  );

  return (
    <View className="items-end gap-1.5">
      <PromptSenderCaption row={row} />
      <ReferenceChips references={references} />
      <MessageImages images={images} imageUrl={imageUrl} />
      <FeedMediaList sources={media} align="end" />
      {text.length > 0 && (
        <UserMessageBubble
          text={text}
          partial={partial}
          unclamped={row.sessionUpdate === 'person_transcript'}
        />
      )}
    </View>
  );
});

function PromptSenderCaption({
  row,
}: Pick<UserMessageProps, 'row'>): React.JSX.Element | null {
  if (row.sessionUpdate !== 'prompt_message') return null;
  const { sender } = row._meta.argo;

  // The Conversation's Prompts are never drawn, so a sender without a title has no caption.
  return 'title' in sender ? (
    <Text role="secondary" tone="muted">
      From {sender.title}
    </Text>
  ) : null;
}
