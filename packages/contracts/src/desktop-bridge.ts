import type { AppleHandoffPlace } from './apple-handoff';
import type { DesktopShare } from './desktop-share';
import type { DevicePlatform } from './devices/device';
import type { ScreenCaptureAnswer } from './operations';
import type { ChartPreviewAnswer, ChartPreviewDraft } from './operations/chart';

// What a continued activity carries, as the system hands it over; the page reads it before it trusts any of it.
export interface AppleHandoffUserInfo {
  readonly version?: unknown;
  readonly serverId?: unknown;
  readonly path?: unknown;
}

// How a Screen share's pick ended: the person shared, cancelled, or the system could not show the picker.
export type ScreenSharePick = 'shared' | 'declined' | 'failed';

// The View menu's text size keys: Command-plus and Command-minus step the text size, Command-0 returns it to the default.
export type TextSizeKey = 'larger' | 'smaller' | 'reset';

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
  // The system's own notifications, shown by the desktop app so the page learns whether the system showed them.
  notifications?: {
    show(alert: DesktopAlert): Promise<DesktopAlertResult>;
    // Calls the listener with the id of each alert the person clicks; returns the unsubscribe.
    onClick(listener: (id: string) => void): () => void;
  };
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
  // The View menu's text size keys (ADR-0026), which replace the page zoom the menu used to step.
  textSize?: {
    // Calls the listener with each key the person presses; returns the unsubscribe.
    onKey(listener: (key: TextSizeKey) => void): () => void;
  };
  // One still picture of the main display for screen sight: the desktop App owns the capture and says why when it cannot.
  screen?: {
    capture(): Promise<ScreenCaptureAnswer>;
    // Tells the desktop App whether this Device turned screen sight on; it refuses every capture until told yes.
    setEnabled(enabled: boolean): void;
  };
  /*
   * A Screen share from the desktop App on macOS: Apple's own content sharing picker asks the person each time, and a
   * picture is taken only when asked. Absent where the system has no picker, so the App offers no share there.
   */
  screenShare?: {
    // Shows the picker and answers with the person's Share or Cancel, however long they take.
    pick(): Promise<ScreenSharePick>;
    // A picture of what the person picked, as a base64 JPEG no longer than 1,280 px; null when nothing is shared.
    frame(): Promise<string | null>;
    stop(): void;
    // Calls the listener when the share ends without the page asking, such as on a locked screen; returns the unsubscribe.
    onStopped(listener: () => void): () => void;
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

export interface DesktopAlert {
  id: string;
  title: string;
  body: string;
  silent: boolean;
}

// `shown: false` carries the system's reason, such as macOS refusing an unsigned or unauthorised app.
export type DesktopAlertResult =
  | { shown: true }
  | { shown: false; reason: string };
