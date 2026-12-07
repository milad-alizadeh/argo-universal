import { app } from 'electron';
import { externalScheme, LinkInbox, screenLinkIn } from './external-links';
import { pageEvents, sendToWindow } from './handle-page-inbox';
import { listenWhenPageAsks } from './page-inbox';

export interface ExternalLinksHost {
  // Makes this app the one the system opens `argo://` links in.
  ownsScheme: boolean;
  showWindow: () => void;
}

export interface ExternalLinks {
  receive: (link: string) => void;
  receiveLaunch: (argv: string[]) => void;
}

// macOS hands a link over as an event, and does so before `ready` on a cold start.
function handleOpenUrl(receive: ExternalLinks['receive']): void {
  app.on('open-url', (event, url): void => {
    event.preventDefault();
    receive(url);
  });
}

const launchLinks =
  (receive: ExternalLinks['receive']): ExternalLinks['receiveLaunch'] =>
  (argv): void => {
    const link = screenLinkIn(argv);

    if (link) receive(link);
  };

/*
 * Opens the system's `argo://` Screen links in the one running app: macOS delivers them as `open-url`, Windows and
 * Linux as an argument of the launch. A link only navigates; the page resolves it. `showWindow` makes a window
 * when none is open, since a link can arrive after the last one closed.
 */
export function handleExternalLinks(
  windowOrigin: string,
  { ownsScheme, showWindow }: ExternalLinksHost,
): ExternalLinks {
  const inbox = new LinkInbox((link): void => sendToWindow('links:open', link));

  const receive = (link: string): void => {
    if (inbox.receive(link)) showWindow();
  };

  // Packaged builds own the scheme; a development run would register the bare Electron binary.
  if (ownsScheme) app.setAsDefaultProtocolClient(externalScheme);

  listenWhenPageAsks(pageEvents, inbox, {
    ready: 'links:ready',
    windowOrigin,
  });

  handleOpenUrl(receive);

  return { receive, receiveLaunch: launchLinks(receive) };
}
