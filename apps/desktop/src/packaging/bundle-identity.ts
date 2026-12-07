import path from 'node:path';
import { productCompatibility } from '@repo/contracts/product-identity';

/*
 * What a packaged Argo.app is, shared by the packaging config and the check that reads the built bundle.
 * The development Electron keeps Electron's own identity, so only a packaged bundle is held to this.
 */

// macOS treats the bundle as Argo and not as Electron; the iOS App is `dev.argo.app` (spec #3088).
export const bundleIdentifier = 'dev.argo.desktop';

// The name under the icon and in the menu bar.
export const bundleDisplayName = 'Argo';

/*
 * Apple continues an activity only between apps of the same team that declare its type, so the iOS App and
 * Argo.app share this one. Declaring it does nothing until Apple Handoff behaviour arrives (ADR-0076).
 */
export const handoffActivityType = 'dev.argo.app.place';

// Argo runs on macOS 15 and later, the oldest system with SF Symbols 6.0 (ADR-0029).
export const minimumSystemVersion = '15.0';

export const bundleUrlScheme = productCompatibility.linkScheme;

/*
 * The desktop main process looks for the CLI and the web export beside its app path, so a packaged bundle
 * carries both under Contents/Resources. One file out of each proves the folder arrived whole enough to use.
 */
export const carriedResources = [
  `cli/bin/${productCompatibility.command}.mjs`,
  'universal-app/dist/index.html',
] as const;

// Where Electron Forge writes the bundle for this Mac's architecture.
export const builtBundlePath = (): string =>
  path.join(
    path.resolve(import.meta.dirname, '../..'),
    'out',
    `${bundleDisplayName}-darwin-${process.arch}`,
    `${bundleDisplayName}.app`,
  );
