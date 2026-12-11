import type { ReactElement, ReactNode } from 'react';
import { View } from 'react-native';
import { FramePane } from '../components/frame-pane/frame-pane';
import { ScaffoldWorkbench } from './scaffold-workbench';
import type { ScaffoldPartProps } from './use-scaffold-layout';

export interface TrailingPanelsProps extends ScaffoldPartProps {
  children: ReactNode;
}

export function ScaffoldTrailingPanels({
  children,
  ...parts
}: TrailingPanelsProps): ReactElement {
  const { inspector, measures, motion } = parts.layout;

  return (
    <>
      <ScaffoldWorkbench {...parts} />
      <View
        pointerEvents="box-none"
        className="absolute flex-row"
        style={{
          left: inspector.offset,
          top: -measures.titleBarHeight,
          bottom: measures.inset,
        }}
      >
        <FramePane
          testID="desktop-inspector"
          surface="glass"
          offset={inspector.offset}
          width={inspector.width}
          hidden={!inspector.open}
          {...motion}
        >
          {children}
        </FramePane>
      </View>
    </>
  );
}
