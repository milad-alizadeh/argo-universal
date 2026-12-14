import { VStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle } from '@expo/ui/swift-ui/modifiers';
import type { ReactElement } from 'react';
import { NativeText } from '#primitives/content/native-text';
import type { SectionHeadingProps } from './field-group-section-heading';

const titleRole = 'heading';

// The subtitle as a stock row's: the secondary shade, one text style down.
const subtitleModifiers = [
  font({ textStyle: 'subheadline' }),
  foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
];

// SwiftUI's Section header takes one view, so the title and subtitle stack in a VStack on the title's edge.
export function SectionHeading(props: SectionHeadingProps): ReactElement {
  return (
    <VStack alignment="leading" spacing={4}>
      {props.title ? (
        <NativeText role={titleRole}>{props.title}</NativeText>
      ) : null}
      {props.subtitle ? (
        <NativeText role="secondary" modifiers={subtitleModifiers}>
          {props.subtitle}
        </NativeText>
      ) : null}
    </VStack>
  );
}
