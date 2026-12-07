import { appleHandoffActivityType } from '@repo/contracts/product-identity';
import type { PageInbox } from './page-inbox';

interface ContinueActivityEvents {
  on(
    event: 'continue-activity',
    listener: (
      event: { preventDefault(): void },
      type: string,
      userInfo: unknown,
    ) => void,
  ): void;
}

export interface ContinuedActivitiesHost {
  inbox: PageInbox<unknown>;
  showWindow: () => void;
}

/*
 * Apple Handoff on the Mac: macOS hands a continued activity over as an event, which can come before the window
 * is ready. Its user info goes to the page as it is; the page reads it and decides where to go (ADR-0076).
 */
export function followContinuedActivities(
  app: ContinueActivityEvents,
  { inbox, showWindow }: ContinuedActivitiesHost,
): void {
  app.on('continue-activity', (event, type, userInfo): void => {
    if (type !== appleHandoffActivityType) return;

    event.preventDefault();
    inbox.receive(userInfo);
    showWindow();
  });
}
