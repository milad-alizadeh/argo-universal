import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { VitePlugin } from '@electron-forge/plugin-vite';
import type { ForgeConfig } from '@electron-forge/shared-types';
import { FuseV1Options, FuseVersion } from '@electron/fuses';
import {
  appleHandoffActivityType,
  productName,
} from '@repo/contracts/product-identity';
import { addAppResources } from './scripts/app-resources';
import {
  appFile,
  eventKitHelper,
  keepAcceptedApp,
  minimumSystemVersion,
} from './scripts/signed-app';
import { appIdentity } from './scripts/signing';

// `pnpm build:app` builds the signed app; a plain `package` builds the main process for tests, unsigned.
const buildingApp = process.env.ARGO_BUILD_APP === '1';

const desktopDirectory = import.meta.dirname;

// The macOS Screen share helper: Apple's content sharing picker and ScreenCaptureKit, built with the system's Swift.
const screenShareHelper = path.join(
  desktopDirectory,
  '.native/argo-screen-share',
);

// The programs Argo signs for Plugins, which the Server puts first on their PATH (ADR-0082).
const helpersDirectory = path.join(desktopDirectory, '.native/helpers');

const architecture = process.arch === 'arm64' ? 'arm64' : 'x86_64';

// Builds one helper from every Swift file in its folder under native/.
function buildSwift(folder: string, output: string): void {
  const sources = readdirSync(path.join(desktopDirectory, folder))
    .filter((file) => file.endsWith('.swift'))
    .map((file) => path.join(desktopDirectory, folder, file));

  mkdirSync(path.dirname(output), { recursive: true });
  execFileSync('/usr/bin/xcrun', [
    'swiftc',
    '-O',
    '-swift-version',
    '5',
    '-target',
    `${architecture}-apple-macos15.0`,
    ...sources,
    '-o',
    output,
  ]);
}

// Builds the helpers on macOS, the only system with the picker and EventKit; elsewhere the App offers neither.
function buildNativeHelpers(): void {
  if (process.platform !== 'darwin') return;
  buildSwift('native/screen-share', screenShareHelper);
  buildSwift('native/eventkit', path.join(helpersDirectory, eventKitHelper));
}

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    ...appIdentity(buildingApp),
    // The macOS helpers ship beside the app's code, outside the asar archive: Resources/argo-screen-share and Resources/helpers.
    extraResource:
      process.platform === 'darwin'
        ? [screenShareHelper, helpersDirectory]
        : [],
    // The system opens `argo://` Screen links in this app; `app://app` stays internal.
    protocols: [{ name: productName, schemes: ['argo'] }],
    extendInfo: {
      LSMinimumSystemVersion: minimumSystemVersion,
      NSUserActivityTypes: [appleHandoffActivityType],
      // Asked the first time a Conversation listens.
      NSMicrophoneUsageDescription: `${productName} listens through the microphone while you talk in a Conversation.`,
      // Asked when the person presses Connect in the Apple Calendar Plugin; argo-eventkit asks while attributed to the app (ADR-0082).
      NSCalendarsFullAccessUsageDescription: `${productName} lets your Agents read, add and change events in your calendars.`,
      NSRemindersFullAccessUsageDescription: `${productName} lets your Agents read, add and change your reminders.`,
    },
  },
  rebuildConfig: {},
  hooks: {
    // Runs before both `start` and `package`, so a development run has the helpers too.
    generateAssets: async (): Promise<void> => buildNativeHelpers(),
    // Adds what the app runs, before it is signed.
    packageAfterCopy: async (_config, appPath): Promise<void> => {
      if (buildingApp) addAppResources(path.dirname(appPath));
    },
    postPackage: async (_config, { outputPaths }): Promise<void> => {
      if (!buildingApp) return;

      for (const output of outputPaths)
        keepAcceptedApp(path.join(output, appFile));
    },
  },
  // Release packaging is out of scope for now, so the generated makers are removed.
  makers: [],
  plugins: [
    new VitePlugin({
      build: [
        {
          entry: 'src/main/main.ts',
          config: 'vite.main.config.mts',
          target: 'main',
        },
        {
          entry: 'src/preload/preload.ts',
          config: 'vite.preload.config.mts',
          target: 'preload',
        },
      ],
      // Desktop has no UI of its own; the window loads the universal app's web build (ADR 0001).
      renderer: [],
    }),
    // Fuses switch Electron features off at package time, before code signing.
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};

export default config;
