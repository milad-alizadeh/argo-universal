import { requireNativeView } from 'expo';
import type { ComposerNativeBlurProps } from './composer-native-blur';

export const NativeComposerBlurView =
  requireNativeView<ComposerNativeBlurProps>(
    'ArgoVoiceGlow',
    'ArgoComposerBlurView',
  );
