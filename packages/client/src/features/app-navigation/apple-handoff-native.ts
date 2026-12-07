import { requireOptionalNativeModule } from 'expo';
import type { AppleHandoffPlace } from './apple-handoff-place';

// apps/universal-app/modules/argo-apple-handoff, which only the iOS App has.
export const appleHandoffNative = requireOptionalNativeModule<{
  // Makes this the App's current user activity; `null` offers nothing.
  offer: (
    activityType: string,
    userInfo: AppleHandoffPlace | null,
  ) => Promise<void>;
}>('ArgoAppleHandoff');
