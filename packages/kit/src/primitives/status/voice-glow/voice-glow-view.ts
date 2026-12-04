import { requireNativeView } from 'expo';
import type { ViewProps } from 'react-native';

interface VoiceGlowViewProps extends ViewProps {
  active: boolean;
  dark: boolean;
  fadeHeight: number;
}

export const VoiceGlowView =
  requireNativeView<VoiceGlowViewProps>('ArgoVoiceGlow');
