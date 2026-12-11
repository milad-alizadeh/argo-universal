import type { AppleHandoffUserInfo } from '@repo/contracts';
import { appleHandoffActivityType } from '@repo/contracts/product-identity';

// What receiving needs of the native module.
export interface ContinuedActivitySource {
  // The user info of the activity held for the App, which is then forgotten; `null` when there is none.
  takeContinued: (activityType: string) => AppleHandoffUserInfo | null;
  // Says each time an activity arrives; the activity itself is only taken, so none is given twice.
  addListener: (
    event: 'onContinue',
    listener: () => void,
  ) => { remove: () => void };
}

// Opens the place the App was continued with, one held since before the App could ask for it first.
export function receiveContinuedPlaces(
  source: ContinuedActivitySource,
  open: (userInfo: AppleHandoffUserInfo) => void,
): () => void {
  const take = (): void => {
    const userInfo = source.takeContinued(appleHandoffActivityType);

    if (userInfo) open(userInfo);
  };

  const subscription = source.addListener('onContinue', take);

  take();

  return () => subscription.remove();
}
