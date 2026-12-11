import { Text } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { useState } from 'react';
import { View } from 'react-native';
import { MediaThumbnail } from '#lib/product/media-thumbnail';
import {
  type ImageSide,
  imageCaption,
  isSvgPath,
  newSideLabel,
  type PixelSize,
  useChangesImages,
} from '../../view/changes-images';
import type { ChangedFile } from '../../view/changes-view-props';

type Side = 'old' | 'new';

const sideTone = { old: 'danger', new: 'success' } as const;

interface SideProps {
  side: Side;
  label: string;
  image: ImageSide | null | undefined;
  svg: boolean;
  onDecode: (failedUri?: string) => void;
}

function ImageSideView(props: SideProps): React.JSX.Element {
  const [size, setSize] = useState<PixelSize>();
  const uri = props.image?.uri;

  return (
    <View className="min-w-0 flex-1 items-center gap-1.5">
      <Text role="control" tone={sideTone[props.side]}>
        {props.label}
      </Text>
      <MediaThumbnail
        testID="changes-image-side"
        name={`${props.label} image`}
        uri={uri}
        unavailable={props.image === null}
        onError={() => props.onDecode(uri)}
        onLoad={(loaded) => {
          setSize(loaded);
          props.onDecode();
        }}
      />
      {props.image && (
        <Text role="secondary" tone="muted">
          {imageCaption(size, props.image.bytes, props.svg)}
        </Text>
      )}
    </View>
  );
}

interface ImageRowProps {
  file: ChangedFile;
  // The old side's name: the Comparison's branch, or "Last commit".
  oldLabel: string;
  // Drawn when the images cannot be: today's status row.
  fallback: React.ReactNode;
}

// The sides a file has: none before it was added, none after it was deleted.
function expectedSides(file: ChangedFile): readonly Side[] {
  if (file.operation === 'add') return ['new'];

  return file.operation === 'delete' ? ['old'] : ['old', 'new'];
}

// Each expected side keeps its place while it loads and identifies which preview could not be displayed.
export function ImageRow(props: ImageRowProps): React.ReactNode {
  const images = useChangesImages().useFileImages(props.file.path);
  const [failed, setFailed] = useState<Partial<Record<Side, string>>>({});
  const sides = expectedSides(props.file);
  const labels = { old: props.oldLabel, new: newSideLabel };

  const missing =
    images === null ||
    (images &&
      sides.some((side) => {
        const image = images[side];

        return image === null || image.uri === failed[side];
      }));

  return (
    <>
      <View
        testID="changes-image-row"
        className="flex-col items-center gap-4 bg-card px-4 py-4 medium:flex-row medium:items-start medium:bg-content medium:px-6"
      >
        {sides.map((side) => {
          const image = images === null ? null : images?.[side];

          return (
            <View
              key={side}
              className={`w-full ${sides.length === 1 ? 'medium:w-1/2' : 'medium:flex-1'}`}
            >
              <ImageSideView
                key={image?.uri}
                side={side}
                label={labels[side]}
                image={image}
                svg={isSvgPath(props.file.path)}
                onDecode={(uri) =>
                  setFailed((current) =>
                    current[side] === uri
                      ? current
                      : { ...current, [side]: uri },
                  )
                }
              />
            </View>
          );
        })}
      </View>
      {missing && props.fallback}
    </>
  );
}
