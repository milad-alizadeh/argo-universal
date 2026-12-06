import { ImageUnavailable } from '@repo/kit/primitives/content/image';
import { Text } from '@repo/kit/primitives/content/text';
import { Image } from 'expo-image';
import type * as React from 'react';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { FirstFrame } from './first-frame';

// `video` is the one 16:9 card a video poster draws in, 120 pt high.
export type ThumbnailSize = 'feed' | 'grid' | 'row' | 'stack' | 'video';

interface MediaThumbnailProps {
  name: string;
  uri?: string;
  // Set when `uri` is a video, whose first frame draws in place of an image.
  video?: boolean;
  unavailable?: boolean;
  size?: ThumbnailSize;
  action?: {
    label: string;
    unavailableLabel?: string;
    onPress?: () => void;
    pressBeforeLoad?: boolean;
  };
  onError?: () => void;
  onLoad?: (size: { width: number; height: number }) => void;
  danger?: boolean;
  testID?: string;
  children?: React.ReactNode;
}

const sizes: Record<ThumbnailSize, string> = {
  feed: 'h-21 w-30 rounded-lg',
  video: 'aspect-video h-30 rounded-lg',
  grid: 'h-21 w-full max-w-30 rounded-lg',
  row: 'size-7.5 rounded-sm',
  stack: 'size-7 rounded-sm border-2 border-card',
};

const fill = { width: '100%', height: '100%' } as const;

export function MediaThumbnail(props: MediaThumbnailProps): React.JSX.Element {
  return <Thumbnail key={props.uri} {...props} />;
}

type Status = 'loading' | 'loaded' | 'failed';

const cardCorners = 'rounded-lg';

const edges: Record<ThumbnailSize, string> = {
  feed: cardCorners,
  video: cardCorners,
  grid: cardCorners,
  row: 'rounded-sm',
  stack: 'rounded-xs',
};

function Thumbnail(props: MediaThumbnailProps): React.JSX.Element {
  const { uri, video, onLoad, onError } = props;
  const [status, setStatus] = useState<Status>('loading');
  const preview = props.unavailable ? 'failed' : status;

  const failed = (): void => {
    setStatus('failed');
    onError?.();
  };

  const loaded = (size: { width: number; height: number }): void => {
    setStatus('loaded');
    onLoad?.(size);
  };

  return (
    <ThumbnailFrame
      {...props}
      status={preview}
      image={
        uri && preview !== 'failed' ? (
          <ThumbnailImage
            uri={uri}
            video={video}
            onLoad={loaded}
            onError={failed}
          />
        ) : null
      }
    />
  );
}

interface ThumbnailImageProps {
  uri: string;
  video: MediaThumbnailProps['video'];
  onLoad: (size: { width: number; height: number }) => void;
  onError: () => void;
}

// An image, or a video's first frame.
function ThumbnailImage({
  uri,
  video,
  onLoad,
  onError,
}: ThumbnailImageProps): React.JSX.Element {
  if (video) return <FirstFrame uri={uri} onLoad={onLoad} onError={onError} />;

  return (
    <Image
      source={uri}
      accessible={false}
      contentFit="cover"
      recyclingKey={uri}
      style={fill}
      onError={onError}
      onLoad={({ source }) =>
        onLoad({ width: source.width, height: source.height })
      }
    />
  );
}

interface FrameProps extends MediaThumbnailProps {
  status: Status;
  image: React.ReactNode;
}

function ThumbnailFrame(props: FrameProps): React.JSX.Element {
  const { name, size = 'feed', action, status } = props;
  const unavailable = status === 'failed';
  const border = props.danger ? 'border-danger' : 'border-border';
  const className = `shrink-0 overflow-hidden bg-muted ${sizes[size]}`;

  const label = unavailable
    ? (action?.unavailableLabel ?? `${name}, preview unavailable`)
    : (action?.label ?? name);

  const content = (
    <>
      {props.image}
      <ThumbnailPlaceholder
        name={name}
        size={size}
        status={status}
        hasOverlay={props.children != null}
      />
      {props.children}
      <View
        aria-hidden
        className={`pointer-events-none absolute inset-0 border ${edges[size]} ${border}`}
      />
    </>
  );

  if (action)
    return (
      <Pressable
        role="button"
        aria-label={label}
        disabled={
          !action.onPress || (!action.pressBeforeLoad && status !== 'loaded')
        }
        onPress={action.onPress}
        className={className}
      >
        {content}
      </Pressable>
    );

  return (
    <View
      testID={props.testID}
      role="img"
      aria-label={label}
      className={className}
    >
      {content}
    </View>
  );
}

interface PlaceholderProps {
  name: string;
  size: ThumbnailSize;
  status: Status;
  hasOverlay: boolean;
}

function ThumbnailPlaceholder({
  name,
  size,
  status,
  hasOverlay,
}: PlaceholderProps): React.JSX.Element | null {
  if (status === 'loaded') return null;

  const compact = size === 'row' || size === 'stack';

  return (
    <View aria-hidden className="pointer-events-none absolute inset-0">
      {status === 'failed' && !hasOverlay && <ImageUnavailable />}
      {status === 'failed' && !compact && (
        <View className="absolute inset-x-2 top-1.5">
          <Text role="badge" tone="muted">
            Unavailable
          </Text>
        </View>
      )}
      {!compact && (
        <View className="absolute inset-x-2 bottom-1.5">
          <Text role="badge" tone="muted" numberOfLines={1}>
            {name}
          </Text>
        </View>
      )}
    </View>
  );
}
