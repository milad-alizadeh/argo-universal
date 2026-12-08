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
  keepAcceptedApp,
  minimumSystemVersion,
} from './scripts/signed-app';
import { appIdentity } from './scripts/signing';

// `pnpm build:app` builds the signed app; a plain `package` builds the main process for tests, unsigned.
const buildingApp = process.env.ARGO_BUILD_APP === '1';

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    ...appIdentity(buildingApp),
    // The system opens `argo://` Screen links in this app; `app://app` stays internal.
    protocols: [{ name: productName, schemes: ['argo'] }],
    extendInfo: {
      LSMinimumSystemVersion: minimumSystemVersion,
      NSUserActivityTypes: [appleHandoffActivityType],
      // Asked the first time a Conversation listens.
      NSMicrophoneUsageDescription: `${productName} listens through the microphone while you talk in a Conversation.`,
    },
  },
  rebuildConfig: {},
  hooks: {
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
