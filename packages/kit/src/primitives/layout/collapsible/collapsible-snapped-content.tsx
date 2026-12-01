import { type ReactElement, useContext, useLayoutEffect } from 'react';
import { View } from 'react-native';
import {
  type CollapsibleLayoutSync,
  contentAccessibility,
  OpenContext,
} from './collapsible-context';
import type { CollapsibleContentProps as ContentProps } from './collapsible-props';
import { CollapsibleRegion } from './collapsible-region';

const closedStyle = { height: 0, overflow: 'hidden' } as const;

type SnappedContentProps = ContentProps & { layoutSync: CollapsibleLayoutSync };

/*
 * In a virtualized list the content opens and shuts in one step. The list places every row below it, so a height
 * that moved over several frames had to be stepped from JavaScript and laid the list out again on each one: on a
 * phone that ran at a third of the frame rate and shook the rows in view (docs/research/feed-list-architecture.md).
 * The list measures the row in the same commit, so the rows below move with it.
 */
export function SnappedContent({
  children,
  className,
  forceMount,
  layoutSync,
  ...props
}: SnappedContentProps): ReactElement | null {
  const open = useContext(OpenContext);
  const { syncLayout } = layoutSync;
  useLayoutEffect(() => {
    syncLayout();
  }, [open, syncLayout]);

  if (!open && !forceMount) return null;

  return (
    <CollapsibleRegion contentProps={props}>
      <View
        className={className}
        style={open ? undefined : closedStyle}
        {...contentAccessibility(open)}
      >
        {children}
      </View>
    </CollapsibleRegion>
  );
}
