import type { SharedValue } from 'react-native-reanimated';

// The token a light takes its colour from.
export type RimLightTone = 'speech' | 'info' | 'warning' | 'danger';

// The box's corners, as `LiquidGlass` names them, so the light follows the edge it is laid over.
export type RimLightCorners = 'sheet' | 'container';

export interface RimLightProps {
  // The light shown. Without one the rim rests as a hairline and nothing animates.
  tone?: RimLightTone;
  // A point of light travels round the edge, or the whole edge holds one steady colour. Reduce Motion always holds it steady.
  travels?: boolean;
  // The way the point goes round.
  direction?: 'clockwise' | 'counterclockwise';
  // How strong the light is, from 0 to 1, read on the UI thread each frame. Without one the point keeps its resting strength.
  level?: SharedValue<number>;
  corners?: RimLightCorners;
  accessibilityLabel?: string;
}
