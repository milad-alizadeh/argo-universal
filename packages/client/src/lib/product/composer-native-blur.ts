import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';

export type ComposerNativeBlurProps = ViewProps & { radius: number };

export const NativeComposerBlurView: ComponentType<ComposerNativeBlurProps> | null =
  null;
