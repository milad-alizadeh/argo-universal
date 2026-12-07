import type { AppleHandoffUserInfo } from '@repo/contracts';
import { appleHandoffActivityType } from '@repo/contracts/product-identity';
import type { PageInbox } from './page-inbox';

export type ContinueActivityListener = (
  event: { preventDefault(): void },
  type: string,
  userInfo: AppleHandoffUserInfo,
) => void;

export interface ContinuedActivitiesHost {
  inbox: PageInbox<AppleHandoffUserInfo>;
  showWindow: () => void;
}

/*
 * Apple Handoff on the Mac: macOS hands a continued activity over as an event, which can come before the window
 * is ready. Its user info goes to the page as it is; the page reads it and decides where to go (ADR-0076).
 */
export function followContinuedActivities(
  onContinueActivity: (listener: ContinueActivityListener) => void,
  { inbox, showWindow }: ContinuedActivitiesHost,
): void {
  onContinueActivity((event, type, userInfo): void => {
    if (type !== appleHandoffActivityType) return;

    event.preventDefault();
    inbox.receive(userInfo);
    showWindow();
  });
}
