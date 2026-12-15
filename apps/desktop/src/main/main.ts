import path from 'node:path';
import type { ServerAddress } from '@repo/contracts';
import { app, BrowserWindow, dialog, ipcMain, Menu, session } from 'electron';
import { createActor } from 'xstate';
import {
  appOrigin,
  handleAppProtocol,
  registerAppScheme,
} from './app-protocol';
import { createWindow, originOf } from './app-window';
import { applicationMenu } from './application-menu';
import { handleDockBadge } from './dock-badge';
import { handleAppleHandoff } from './handle-apple-handoff';
import { handleChartPreview } from './handle-chart-preview';
import { handleExternalLinks } from './handle-external-links';
import { pageEvents, sendToWindow } from './handle-page-inbox';
import { handleScreenCapture } from './handle-screen-capture';
import { handleScreenShare } from './handle-screen-share';
import { launchMode } from './launch-mode';
import { adoptLoginShellPath } from './login-path';
import { answerAppPermissionRequests } from './microphone-permission';
import { handleNotificationAlerts } from './notification-alerts';
import { handleNotificationSettings } from './notification-settings';
import { handlePairingChannel } from './pairing-channel';
import { handleProjectFolder } from './project-folder';
import { reportUnexpectedFailure } from './report-unexpected-failure';
import { reportFailure } from './server-failure-dialog';
import { serverConnectionMachine } from './server-machine';
import { resolveHome } from './server-process';
import { handleServerRetry } from './server-retry';
import { attachServerToken } from './server-token';
import { handleShareMenu } from './share-menu';
import { handleSymbolImages } from './symbol-images';
import { handleWindowBackground } from './window-background';
import { handleWindowControls } from './window-controls';
import { handleWindowMinimized } from './window-minimized';
import { handleWindowShow } from './window-show';

// The dev script sets the Expo web dev URL; without it the window loads the web export over app://.
const webDevelopmentUrl = process.env.ARGO_EXPO_WEB_URL;

const appDirectory = app.getAppPath();

const cliDirectory = path.join(appDirectory, '../cli');

// Programs Argo signs for Plugins: in the packaged App's Resources, or built into `.native` for a development run (forge.config.mts, ADR-0082).
const builtHelpers = app.isPackaged
  ? path.join(process.resourcesPath, 'helpers')
  : path.join(appDirectory, '.native', 'helpers');

const helpersDirectory =
  process.platform === 'darwin' ? builtHelpers : undefined;

const webExportDirectory = path.join(appDirectory, '../universal-app/dist');

const windowOrigin = webDevelopmentUrl
  ? originOf(webDevelopmentUrl)
  : appOrigin;

// Tests give each launch its own app data, so launches neither share the single-instance lock nor touch the owner's.
const userDataDirectory = process.env.ARGO_USER_DATA_DIRECTORY;

if (userDataDirectory) app.setPath('userData', userDataDirectory);

const { runsInBackground, staysHidden, ownsScheme, adoptsLoginPath } =
  launchMode({
    packaged: app.isPackaged,
    background: process.env.ARGO_BACKGROUND,
  });

if (runsInBackground && process.platform === 'darwin') {
  app.setActivationPolicy('accessory');
}

registerAppScheme();

const serverUrl = (address: ServerAddress): string =>
  `ws://127.0.0.1:${address.port}`;

// Makes sure a Supervisor runs, adopting one that already runs; on quit it stops only one that it started, and none when the Server is set to keep running.
const home = resolveHome();

const server = createActor(serverConnectionMachine, {
  input: {
    home,
    cliDirectory,
    ...(helpersDirectory && { helpersDirectory }),
    askToKeepSessions: async (running): Promise<boolean> => {
      const { response } = await dialog.showMessageBox({
        type: 'question',
        message: `${running} Sessions are running. Keep them going?`,
        buttons: ['Keep', 'Stop'],
        defaultId: 0,
        cancelId: 0,
      });

      return response === 0;
    },
  },
});

const showAppWindow = (url: string): void =>
  createWindow(url, {
    origin: windowOrigin,
    developmentUrl: webDevelopmentUrl,
    background: runsInBackground,
  });

handleWindowControls(windowOrigin);

if (!staysHidden) handleWindowShow(windowOrigin);

handleNotificationSettings(windowOrigin);

handleNotificationAlerts(windowOrigin);

handleWindowMinimized(windowOrigin);

handleWindowBackground(windowOrigin);

handleShareMenu(windowOrigin);

handleProjectFolder(windowOrigin);

handlePairingChannel(windowOrigin);

if (process.platform === 'darwin') handleSymbolImages(windowOrigin);

const retryServer = (): void => server.send({ type: 'server.retry' });

handleServerRetry(windowOrigin, retryServer);

let serverStarted = false;

let currentUrl: string | null = null;

// A window for what the system hands over after the last one closed; before the Server is ready there is none to make.
const openClosedWindow = (): void => {
  if (currentUrl && BrowserWindow.getAllWindows().length === 0)
    showAppWindow(currentUrl);
};

// Screen links the system opens in this app (`argo://`), kept apart from `app://app`, which serves its assets.
const links = handleExternalLinks(windowOrigin, {
  ownsScheme,
  showWindow: openClosedWindow,
});

// Registered before `ready`, so the activity that starts a cold launch is not lost.
handleAppleHandoff(
  {
    platform: process.platform,
    app,
    ipcMain,
    windows: BrowserWindow,
    pageEvents,
    send: sendToWindow,
  },
  { windowOrigin, showWindow: openClosedWindow },
);

// The Server is listening: its page's media loads carry no Origin, so this process proves them with the user token (#1696).
function serverReady(address: ServerAddress): void {
  currentUrl = serverUrl(address);
  void attachServerToken({
    session: session.defaultSession,
    home,
    port: address.port,
  });

  if (BrowserWindow.getAllWindows().length === 0) showAppWindow(currentUrl);
}

function listenToServer(): void {
  const setOwnSessionBadge = handleDockBadge(windowOrigin);

  server.on('server.ready', ({ address }): void => serverReady(address));
  server.on('badge.changed', ({ attention }): void => {
    setOwnSessionBadge(attention);
  });
  server.on('server.failed', ({ failure }): void =>
    reportFailure(failure, retryServer),
  );
  server.subscribe({
    error: (error): void => reportUnexpectedFailure(String(error)),
  });
}

const start = (): void => {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate(applicationMenu(process.platform)),
  );

  if (!webDevelopmentUrl) handleAppProtocol(webExportDirectory);
  handleChartPreview(windowOrigin, webDevelopmentUrl, webExportDirectory);

  // The microphone a Conversation listens through: asked for on first use, and only by the App's own page. The session exists only once the app is ready.
  answerAppPermissionRequests(session.defaultSession, windowOrigin);
  // The screen picture for screen sight, taken here and handed to the App's own page only.
  handleScreenCapture(windowOrigin);
  // A Screen share through Apple's own picker, from the App's own page only.
  handleScreenShare(windowOrigin);

  listenToServer();
  server.start();
  serverStarted = true;

  // On macOS, clicking the dock icon with no window open opens one.
  app.on('activate', openClosedWindow);
};

// A second launch hands over to the first one, which shows its window, and quits.
if (app.requestSingleInstanceLock()) {
  links.receiveLaunch(process.argv);

  app.on('second-instance', (_event, argv): void => {
    links.receiveLaunch(argv);
    const window = BrowserWindow.getAllWindows()[0];

    if (!window || staysHidden) return;

    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  });

  const loginPath = adoptsLoginPath ? adoptLoginShellPath() : undefined;

  void Promise.all([app.whenReady(), loginPath]).then(start);
} else {
  app.quit();
}

// Quit waits for the Server machine, which stops the Supervisor only if this app started it.
server.subscribe({
  complete: (): void => {
    queueMicrotask((): void => app.quit());
  },
});

app.on('before-quit', (event): void => {
  if (!serverStarted || server.getSnapshot().status !== 'active') return;
  event.preventDefault();
  server.send({ type: 'app.quit' });
});

// Closing the last window quits, except on macOS, where the app stays until Cmd+Q.
app.on('window-all-closed', (): void => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
