import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { VitePlugin } from '@electron-forge/plugin-vite';
import type { ForgeConfig } from '@electron-forge/shared-types';
import { FuseV1Options, FuseVersion } from '@electron/fuses';

const desktopDirectory = import.meta.dirname;

// The macOS Screen share helper: Apple's content sharing picker and ScreenCaptureKit, built with the system's Swift.
const screenShareHelper = path.join(
  desktopDirectory,
  '.native/argo-screen-share',
);

const architecture = process.arch === 'arm64' ? 'arm64' : 'x86_64';

// Builds the helper on macOS, the only system with the picker; elsewhere the App offers no share.
function buildScreenShareHelper(): void {
  if (process.platform !== 'darwin') return;
  mkdirSync(path.dirname(screenShareHelper), { recursive: true });
  execFileSync('/usr/bin/xcrun', [
    'swiftc',
    '-O',
    '-swift-version',
    '5',
    '-target',
    `${architecture}-apple-macos15.0`,
    path.join(desktopDirectory, 'native/screen-share/main.swift'),
    '-o',
    screenShareHelper,
  ]);
}

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    // The macOS Screen share helper ships beside the app's code, outside the asar archive.
    extraResource: process.platform === 'darwin' ? [screenShareHelper] : [],
    // The system opens `argo://` Screen links in this app; `app://app` stays internal.
    protocols: [{ name: 'Argo', schemes: ['argo'] }],
    // Argo runs on macOS 15 and later, the oldest system with SF Symbols 6.0 (ADR-0029).
    extendInfo: {
      LSMinimumSystemVersion: '15.0',
      // Asked the first time a Conversation listens.
      NSMicrophoneUsageDescription:
        'Argo listens through the microphone while you talk in a Conversation.',
    },
  },
  rebuildConfig: {},
  // Runs before both `start` and `package`, so a development run has the helper too.
  hooks: { generateAssets: async () => buildScreenShareHelper() },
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
