import { Group, RNHostView } from '@expo/ui/swift-ui';
import { ignoreSafeArea } from '@expo/ui/swift-ui/modifiers';
import type { ReactElement, ReactNode } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { hasLiquidGlass } from '#kit/native-header';
import { cn } from '#kit/utils';
import { SheetBody } from './sheet-body';
import type { SheetProps } from './sheet-props';

type ContentProps = SheetProps & {
  fill: boolean;
  // A popover's page width; a fitted sheet's page takes the screen's.
  width?: number;
  underHeader?: boolean;
  children: ReactNode;
};

/*
 * React Native content in the SwiftUI sheet, in RNHostView's two documented modes: matching its
 * content's size, so a fitted sheet takes the content's height, or filling the presentation for a
 * page under detents. A fitted page has no width to measure against, so it takes the screen's.
 */
export function SheetContent(props: ContentProps): ReactElement {
  const content = <HostedContent {...props} />;

  if (!props.fill) return content;

  return (
    <Group modifiers={props.underHeader ? throughHeader : throughBottom}>
      {content}
    </Group>
  );
}

// A filled sheet extends the viewport; the scroller keeps its own content clear of the edges.
const throughBottom = [
  ignoreSafeArea({ regions: 'container', edges: 'bottom' }),
];

const throughHeader = [
  ignoreSafeArea({ regions: 'container', edges: 'vertical' }),
];

function HostedContent(props: ContentProps): ReactElement {
  const width = useScreenWidth(props.width);

  return (
    <RNHostView matchContents={!props.fill}>
      <View
        style={props.fill ? undefined : { width }}
        className={cn(props.fill && 'flex-1', !hasLiquidGlass && 'bg-content')}
      >
        <SheetBody {...props} />
      </View>
    </RNHostView>
  );
}

function useScreenWidth(popover: number | undefined): number {
  const screen = useWindowDimensions().width;

  return popover ?? screen;
}
