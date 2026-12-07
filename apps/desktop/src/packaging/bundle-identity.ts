import {
  productCompatibility,
  productName,
} from '@repo/contracts/product-identity';

/*
 * What a packaged Argo.app is, shared by the packaging config and the check that reads the built bundle.
 * The development Electron keeps Electron's own identity, so only a packaged bundle is held to this.
 */

// macOS treats the bundle as Argo and not as Electron; the iOS App is `dev.argo.app` (spec #3088).
export const bundleIdentifier = 'dev.argo.desktop';

// The name under the icon and in the menu bar.
export const bundleDisplayName = productName;

/*
 * Apple continues an activity only between apps of the same team that declare its type, so the iOS App and
 * Argo.app share this one. Declaring it does nothing until Apple Handoff behaviour arrives (ADR-0076).
 */
export const handoffActivityType = 'dev.argo.app.place';

// Argo runs on macOS 15 and later, the oldest system with SF Symbols 6.0 (ADR-0029).
export const minimumSystemVersion = '15.0';

// Asked for the first time a Conversation listens.
export const microphoneUsage = `${productName} listens through the microphone while you talk in a Conversation.`;

export const bundleUrlScheme = productCompatibility.linkScheme;

/*
 * The main process looks for the CLI and the web export beside its app path, which inside a packaged bundle is
 * Contents/Resources. `extraResource` copies a folder there under its own name, so these are the two it carries.
 */
export const resourceFolders = {
  cli: 'cli',
  webExport: 'universal-app',
} as const;

// One file out of each carried folder, which proves the folder arrived whole enough to use.
export const carriedResources = [
  `${resourceFolders.cli}/bin/${productCompatibility.command}.mjs`,
  `${resourceFolders.webExport}/dist/index.html`,
] as const;
