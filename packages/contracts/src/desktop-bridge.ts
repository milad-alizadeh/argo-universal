import type { DesktopShare } from './desktop-share';
import type { DevicePlatform } from './devices/device';
import type { ScreenCaptureAnswer } from './operations';
import type { ChartPreviewAnswer, ChartPreviewDraft } from './operations/chart';

// The place an App offers by Apple Handoff, as its activity's user info (ADR-0076).
export interface AppleHandoffPlace {
  version: 1;
  // The id the Server gives its Screen links, never the App's own handle for it.
  serverId: string;
  // The route path with its search params.
  path: string;
}

// What a continued activity carries, as the system hands it over; the page reads it before it trusts any of it.
export interface AppleHandoffUserInfo {
  readonly version?: unknown;
  readonly serverId?: unknown;
  readonly path?: unknown;
}

export interface DesktopBridge {
  serverUrl: string | null;
  pairing?: {
    platform: DevicePlatform;
    deviceKey(): Promise<string>;
    connect(
      address: { host: string; port: number },
      events: {
        open(): void;
        data(bytes: Uint8Array): void;
        close(message?: string): void;
      },
    ): { write(bytes: Uint8Array): void; close(): void };
  };
  // Native directory selection only; the Server still registers the Project. Cancel returns null.
  chooseProjectFolder?: () => Promise<string | null>;
  share?: (content: DesktopShare) => Promise<void>;
  // Asks the desktop App to make sure a Supervisor runs, because a Server it started can be gone rather than out of reach.
  retryServer: () => void;
  window: {
    getZoomFactor?(): number;
    show(): void;
    minimize(): void;
    maximize(): void;
    close(): void;
    // The window's own colour, shown where the page has not painted; as sRGB hex.
    setBackgroundColor(color: string): void;
    // Linux keeps a minimized window visible and focused to the page, so only the desktop app can tell.
    isMinimized(): boolean;
    // Calls the listener on each minimize and restore; returns the unsubscribe.
    onMinimizedChange(listener: (minimized: boolean) => void): () => void;
  };
  setSessionBadge?: (attention: number) => void;
  openNotificationSettings?: () => void;
  // Screen links the system opens in this app (`argo://`), which the desktop app has already checked for shape.
  links: {
    // Calls the listener with each link, the ones that arrived before the page could listen first; returns the unsubscribe.
    onOpen(listener: (link: string) => void): () => void;
  };
  // Apple Handoff (ADR-0076), which only the Mac has.
  appleHandoff?: {
    // Calls the listener with each continued activity's user info, the ones held for the page first; returns the unsubscribe.
    onContinue(listener: (userInfo: AppleHandoffUserInfo) => void): () => void;
    // The place the page shows, which the Mac offers while its window is focused; `null` offers nothing.
    offer(place: AppleHandoffPlace | null): void;
  };
  // One still picture of the main display for screen sight: the desktop App owns the capture and says why when it cannot.
  screen?: {
    capture(): Promise<ScreenCaptureAnswer>;
    // Tells the desktop App whether this Device turned screen sight on; it refuses every capture until told yes.
    setEnabled(enabled: boolean): void;
  };
  chartPreview?: {
    capture(draft: ChartPreviewDraft): Promise<ChartPreviewAnswer>;
  };
  symbols?: {
    render: (request: {
      name: string;
      pointSize: number;
    }) => Promise<string | null>;
  };
}
