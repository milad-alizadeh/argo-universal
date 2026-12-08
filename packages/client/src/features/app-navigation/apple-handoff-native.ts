import type { AppleHandoffPlace } from '@repo/contracts';
import { requireOptionalNativeModule } from 'expo';
import type { ContinuedActivitySource } from './apple-handoff-receiving';

// apps/universal-app/modules/argo-apple-handoff, which only the iOS App has.
export const appleHandoffNative = requireOptionalNativeModule<
  ContinuedActivitySource & {
    // Makes this the App's current user activity; `null` offers nothing.
    offer: (
      activityType: string,
      userInfo: AppleHandoffPlace | null,
    ) => Promise<void>;
  }
>('ArgoAppleHandoff');
