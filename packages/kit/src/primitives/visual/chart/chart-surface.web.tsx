import { Canvas } from '@shopify/react-native-skia';
import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import type { ChartExplicitSize } from 'victory-native';
import type { ChartSurfaceProps } from './chart-surface';

const frame = { flex: 1, overflow: 'hidden' } as const;

function StillSurface({ children }: ChartSurfaceProps): React.JSX.Element {
  const [size, setSize] = useState<ChartExplicitSize | null>(null);

  function measure({
    nativeEvent: {
      layout: { width, height },
    },
  }: LayoutChangeEvent): void {
    setSize((previous) => {
      if (width <= 0 || height <= 0) return null;

      return previous?.width === width && previous.height === height
        ? previous
        : { width, height };
    });
  }

  return (
    <View onLayout={measure} style={frame}>
      {size ? (
        <Canvas style={size} __destroyWebGLContextAfterRender>
          {children({ explicitSize: size, headless: true })}
        </Canvas>
      ) : null}
    </View>
  );
}

export function ChartSurface({
  still,
  children,
}: ChartSurfaceProps): React.JSX.Element {
  return still ? <StillSurface>{children}</StillSurface> : <>{children({})}</>;
}
