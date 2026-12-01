import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import { lazy, Suspense } from 'react';
import type { RimLightProps } from './rim-light-props';

// CanvasKit loads once, then the renderer that draws with it. Nothing is drawn in the light's place meanwhile.
const LazyRimLight = lazy(async () => {
  await LoadSkiaWeb({ locateFile: (file: string): string => `/${file}` });

  return import('./rim-light-renderer');
});

export function RimLightLoader(props: RimLightProps): React.JSX.Element {
  return (
    <Suspense fallback={null}>
      <LazyRimLight {...props} />
    </Suspense>
  );
}
