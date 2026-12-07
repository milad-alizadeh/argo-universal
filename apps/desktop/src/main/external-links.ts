import { parseScreenLink } from '@repo/contracts/navigation';
import { productCompatibility } from '@repo/contracts/product-identity';
import { PageInbox } from './page-inbox';

// The scheme the system hands to this app. It is separate from `app://app`, which serves the App's own assets.
export const externalScheme = productCompatibility.linkScheme;

const accepted = (link: string): boolean => parseScreenLink(link).ok;

// The Screen link a launch's arguments carry, as Windows and Linux hand it over; anything else is ignored.
export const screenLinkIn = (argv: readonly string[]): string | undefined =>
  argv.find(accepted);

// Screen links the system opened in this app. Only a well-formed one is kept; the page checks it again.
export class LinkInbox extends PageInbox<string> {
  public override receive(link: string): boolean {
    if (!accepted(link)) return false;

    super.receive(link);

    return true;
  }
}
