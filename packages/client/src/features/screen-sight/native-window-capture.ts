import { requireOptionalNativeModule } from 'expo';

export const windowCapture = requireOptionalNativeModule<{
  capture: () => Promise<string | null>;
}>('ArgoWindowCapture');
