import type { ReactElement } from 'react';
import { Platform, View } from 'react-native';
import { useListPlace } from '#kit/list-place';
import { NativeText } from '#primitives/content/native-text';

export type SectionHeadingProps = { title?: string; subtitle?: string };

// Expo's web header pads its title 16 in from the card; in a sheet's inset its title starts on the cards' edge instead.
const onCardEdge = { marginLeft: -16 };

const stacked = { gap: 4 };

const titleRole = 'heading';

export function SectionHeading(props: SectionHeadingProps): ReactElement {
  const place = useListPlace();
  const flush = Platform.OS === 'web' && place === 'inset';

  return (
    <View style={[stacked, flush && onCardEdge]}>
      {props.title ? (
        <NativeText role={titleRole}>{props.title}</NativeText>
      ) : null}
      {props.subtitle ? (
        <NativeText role="secondary" tone="muted">
          {props.subtitle}
        </NativeText>
      ) : null}
    </View>
  );
}
