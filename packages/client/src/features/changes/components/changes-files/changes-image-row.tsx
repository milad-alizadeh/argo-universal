import { Text } from '@repo/kit/primitives/content/text';
import { Image } from 'expo-image';
import type * as React from 'react';
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Defs, Pattern, Rect } from 'react-native-svg';
import { withUniwind } from 'uniwind';
import {
  type FileImages,
  type ImageSide,
  imageCaption,
  isSvgPath,
  newSideLabel,
  type PixelSize,
  useChangesImages,
} from '../../view/changes-images';
import type { ChangedFile } from '../../view/changes-view-props';

const ThemedRect = withUniwind(Rect, {
  fill: { fromClassName: 'fillClassName', styleProperty: 'backgroundColor' },
});

const checkerSquare = 8;

// Under the whole box, not inside its padding.
const behind = {
  position: 'absolute',
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
} as const;

// Transparent pixels show over a checkerboard, as in every image diff, so an image's edges and holes can be seen.
function Checkerboard(): React.JSX.Element {
  const tile = checkerSquare * 2;

  return (
    <Svg width="100%" height="100%" style={behind}>
      <Defs>
        <Pattern
          id="checker"
          width={tile}
          height={tile}
          patternUnits="userSpaceOnUse"
        >
          <ThemedRect
            width={checkerSquare}
            height={checkerSquare}
            fillClassName="bg-muted"
          />
          <ThemedRect
            x={checkerSquare}
            y={checkerSquare}
            width={checkerSquare}
            height={checkerSquare}
            fillClassName="bg-muted"
          />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#checker)" />
    </Svg>
  );
}

type Side = 'old' | 'new';

const sideTone = { old: 'danger', new: 'success' } as const;

const sideBorder = { old: 'border-danger', new: 'border-success' } as const;

interface SideProps {
  side: Side;
  label: string;
  image: ImageSide;
  svg: boolean;
  onFailed: () => void;
}

const fill = { width: '100%', height: '100%' } as const;

/*
 * One side: its Comparison name above, the image on a checkerboard inside a danger or success edge, and its pixel size
 * and file size under it once it has drawn.
 */
function ImageSideView(props: SideProps): React.JSX.Element {
  const [size, setSize] = useState<PixelSize>();

  return (
    <View className="min-w-0 flex-1 items-center gap-1.5">
      <Text role="secondary" tone={sideTone[props.side]} className="font-semibold">
        {props.label}
      </Text>
      <View
        testID="changes-image-side"
        role="img"
        aria-label={`${props.label} image`}
        className={`h-44 w-full overflow-hidden border bg-card p-4 medium:h-72 medium:p-8 ${sideBorder[props.side]}`}
      >
        <Checkerboard />
        <Image
          source={props.image.uri}
          // A drawing scales to the box; pixels never grow past their own size.
          contentFit={props.svg ? 'contain' : 'scale-down'}
          accessible={false}
          recyclingKey={props.image.uri}
          style={fill}
          onError={props.onFailed}
          onLoad={({ source }) =>
            setSize({ width: source.width, height: source.height })
          }
        />
      </View>
      <Text role="secondary" tone="muted">
        {imageCaption(size, props.image.bytes, props.svg)}
      </Text>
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

type Drawn = { side: Side; image: ImageSide }[];

// Every side the file has, or none when the Server left one out: a half-drawn change would read as an added or removed file.
function drawnSides(file: ChangedFile, images: FileImages): Drawn | null {
  const drawn: Drawn = [];

  for (const side of expectedSides(file)) {
    const image = images[side];

    if (!image) return null;
    drawn.push({ side, image });
  }

  return drawn;
}

/*
 * A changed image drawn instead of its diff: an added file's new side, a removed file's old side, a modified file's
 * two side by side, stacked on a phone. While the Server reads them nothing is drawn; when it will not, or a side
 * cannot be decoded, the fallback is.
 */
export function ImageRow(props: ImageRowProps): React.ReactNode {
  const images = useChangesImages().useFileImages(props.file.path);
  const [failed, setFailed] = useState(false);

  if (images === undefined) return null;

  const shown = images && drawnSides(props.file, images);

  if (failed || !shown) return props.fallback;

  const labels = { old: props.oldLabel, new: newSideLabel };

  return (
    <View
      testID="changes-image-row"
      className="flex-col items-center gap-4 bg-card px-4 py-4 medium:flex-row medium:items-start medium:bg-content medium:px-6"
    >
      {shown.map(({ side, image }) => (
        <View
          key={side}
          className={`w-full ${shown.length === 1 ? 'medium:w-1/2' : 'medium:flex-1'}`}
        >
          <ImageSideView
            side={side}
            label={labels[side]}
            image={image}
            svg={isSvgPath(props.file.path)}
            onFailed={() => setFailed(true)}
          />
        </View>
      ))}
    </View>
  );
}
