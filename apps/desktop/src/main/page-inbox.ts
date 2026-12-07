import { isTrustedWindow } from './trusted-window';

/*
 * What the system handed this app for its page. It waits until the window's page is listening, so a cold start
 * loses nothing.
 */
export class PageInbox<Item> {
  private pending: Item[] = [];
  private listening = false;
  public constructor(private readonly send: (item: Item) => void) {}

  public receive(item: Item): void {
    if (this.listening) this.send(item);
    else this.pending.push(item);
  }

  public listen(): void {
    this.listening = true;
    const held = this.pending;
    this.pending = [];

    for (const item of held) this.send(item);
  }

  public stopListening(): void {
    this.listening = false;
  }
}

interface Navigation {
  isMainFrame: boolean;
  isSameDocument: boolean;
}

export interface Page {
  on(
    event: 'did-start-navigation',
    listener: (navigation: Navigation) => void,
  ): void;
  on(event: 'did-navigate' | 'destroyed', listener: () => void): void;
}

// A new document or a closed window drops the page's listener; a move between Screens keeps it.
export function followPage(
  page: Page,
  inbox: Pick<PageInbox<never>, 'stopListening'>,
): void {
  page.on('did-start-navigation', ({ isMainFrame, isSameDocument }): void => {
    if (isMainFrame && !isSameDocument) inbox.stopListening();
  });
  page.on('destroyed', (): void => inbox.stopListening());
}

// The two things the system tells the main process about the App's pages.
export interface PageEvents {
  onMessage(
    channel: string,
    listener: (event: Parameters<typeof isTrustedWindow>[0]) => void,
  ): void;
  onPageCreated(listener: (page: Page) => void): void;
}

// The App's own page asks on `ready` once it listens, and a reload stops it until it asks again.
export function listenWhenPageAsks(
  events: PageEvents,
  inbox: Pick<PageInbox<never>, 'listen' | 'stopListening'>,
  { ready, windowOrigin }: { ready: string; windowOrigin: string },
): void {
  events.onMessage(ready, (event): void => {
    if (isTrustedWindow(event, windowOrigin)) inbox.listen();
  });
  events.onPageCreated((page): void => followPage(page, inbox));
}
