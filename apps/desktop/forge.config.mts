import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { VitePlugin } from '@electron-forge/plugin-vite';
import type { ForgeConfig } from '@electron-forge/shared-types';
import { FuseV1Options, FuseVersion } from '@electron/fuses';
import {
  bundleDisplayName,
  bundleIdentifier,
  bundleUrlScheme,
  handoffActivityType,
  minimumSystemVersion,
} from './src/packaging/bundle-identity';
import {
  bundleResourcePaths,
  stageBundleResources,
} from './src/packaging/bundle-resources';

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    // Argo.app, so macOS treats it as Argo and not as Electron; the development Electron keeps its own identity.
    name: bundleDisplayName,
    appBundleId: bundleIdentifier,
    // The system opens `argo://` Screen links in this app; `app://app` stays internal.
    protocols: [{ name: bundleDisplayName, schemes: [bundleUrlScheme] }],
    // The CLI and the web export, which the main process looks for beside its app path.
    extraResource: bundleResourcePaths,
    extendInfo: {
      // Argo runs on macOS 15 and later, the oldest system with SF Symbols 6.0 (ADR-0029).
      LSMinimumSystemVersion: minimumSystemVersion,
      // Asked the first time a Conversation listens.
      NSMicrophoneUsageDescription:
        'Argo listens through the microphone while you talk in a Conversation.',
      // Declared so Apple Handoff can reach this app; behaviour arrives with it (ADR-0076).
      NSUserActivityTypes: [handoffActivityType],
    },
  },
  rebuildConfig: {},
  // Release packaging is out of scope for now, so the generated makers are removed.
  makers: [],
  hooks: {
    prePackage: async (): Promise<void> => {
      await stageBundleResources();
    },
  },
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
