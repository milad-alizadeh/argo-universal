import type { ImageContent } from '@repo/contracts';
import { Icon } from '@repo/kit/primitives/content/icon';
import { Text } from '@repo/kit/primitives/content/text';
import { ListDragHandle } from '@repo/kit/primitives/lists/list';
import { ListItem } from '@repo/kit/primitives/lists/list-item';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { type ImageUrl, useBlobRefSource } from '#features/feed';
import { MediaThumbnail } from '#lib/product/media-thumbnail';
import {
  attachmentSummary,
  imageName,
  queuedImages,
  queuedTime,
  queueLabel,
} from './queue-content';
import { EditControls } from './queue-controls';
import type { QueueRowProps } from './queue-types';
import { useQueueRow, type QueueRow as Row } from './use-queue-row';

export function QueueRow(props: QueueRowProps & { id: string }): ReactElement {
  const row = useQueueRow(props);

  return (
    <View testID="queued-prompt-row">
      <QueuedRowContent {...row} />
    </View>
  );
}

const queueGrip = (
  <ListDragHandle>
    <Icon name="grip" size="sm" tone="muted" testID="queue-reorder-grip" />
  </ListDragHandle>
);

function QueuedRowContent(row: Row): ReactElement {
  const label = queueLabel(row.row);

  return (
    <ListItem
      id={row.row.id}
      title={label.text}
      subtitle={queueSubtitle(row) ?? label.from}
      role="group"
      leading={queueGrip}
      trailing={
        <QueuedPreview row={row.row} imageUrl={row.imageUrl} now={row.now} />
      }
      trailingAccessories={row.editing ? undefined : <EditControls {...row} />}
    />
  );
}

// Each image a Prompt carries draws at most this many thumbnails; the line keeps its room for the title.
const thumbnailsShown = 3;

type PreviewProps = Pick<Row, 'imageUrl' | 'now'> & { row: Row['row'] };

// The images the Prompt carries, as the Feed draws them in a row, then when it was queued. A narrow line keeps its room for the title.
function QueuedPreview({ row, imageUrl, now }: PreviewProps): ReactElement {
  const time = queuedTime(row.queuedAt, now);
  const images = imageUrl ? queuedImages(row.prompt) : [];

  return (
    <View className="hidden shrink-0 flex-row items-center gap-2 wide:flex">
      {imageUrl &&
        images
          .slice(0, thumbnailsShown)

          .map((image) => (
            <QueuedImage
              key={image.blob.blobId}
              image={image}
              imageUrl={imageUrl}
            />
          ))}
      {time ? <Text tone="muted">{time}</Text> : null}
    </View>
  );
}

function QueuedImage({
  image,
  imageUrl,
}: {
  image: ImageContent;
  imageUrl: ImageUrl;
}): ReactElement {
  const uri = useBlobRefSource(imageUrl, image.blob);

  return (
    <MediaThumbnail
      name={imageName(image)}
      uri={uri || undefined}
      unavailable={uri === null}
      size="row"
    />
  );
}

function queueSubtitle(row: Row): string | undefined {
  if (row.error) return row.error;

  return heldSubtitle(row);
}

function heldSubtitle(row: Row): string | undefined {
  if ([row.editing, row.holds.includes(row.row.id)].some(Boolean))
    return 'Editing…';

  return attachmentSummary(row.row.prompt) || undefined;
}
