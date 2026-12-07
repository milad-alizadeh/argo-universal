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
export class LinkInbox {
  private readonly inbox: PageInbox<string>;

  public constructor(send: (link: string) => void) {
    this.inbox = new PageInbox(send);
  }

  // Says whether the link was kept.
  public receive(link: string): boolean {
    if (!accepted(link)) return false;

    this.inbox.receive(link);

    return true;
  }

  public listen(): void {
    this.inbox.listen();
  }

  public stopListening(): void {
    this.inbox.stopListening();
  }
}
