export { createPluginsRouter, type PluginsRouterDeps } from './router';

export { createPluginRuntime } from './runtime/create-runtime';

export { PluginService } from './service';

export type { DraftSessions } from './drafts/draft-review';

export { PluginOperationService } from './operations';

export { LoaderPages, type Asking } from './pages';

export type { PluginServiceDeps } from './located-plugins';

export { discoverPlugins } from './discovery/loader';

export { Plugins } from './plugins';

export type { PluginServerOptions } from './assemble';

export { PluginRuntime } from './runtime/plugin-runtime';

export { HookPort } from './hooks/hook-port';

export { BaseBranchPort } from './slots/base-branch-port';

export { HeldSecrets } from './services/held-secrets';

/*
 * The loopback callback and the browser Argo's own sign-ins run through, on the Server Device. The listener routes by
 * `state` alone, so Core reaches it with no Plugin to be keyed by (#2622).
 */
export {
  OAuthListener,
  portTakenMessage,
  redirectUri,
  type OAuthCallback,
} from './accounts/oauth-listener';

export { openAuthorizeUrl } from './accounts/platform-opener';

export { serverDeviceOnly } from './accounts/server-device';

/*
 * How Argo keeps a token it has to refresh: the one shape and the one expiry rule, which the kit's Plugin sign-ins and
 * Core's own MCP sign-ins both keep to (#2622).
 */
export {
  dueRefresh,
  expiresAtMsOf,
  KeptToken,
  secretOf as keptSecretOf,
  tokenFromSecret,
  tokenLender,
  type Secrets as KeptSecrets,
  type Refreshed,
} from './kit/kept-token';

export {
  coreSecretService,
  osSecretStore,
  pluginSettingsSecretService,
  type SecretStore,
} from './services/secret-store';

export type { OAuthOptions } from './accounts/plugin-oauth';

export type { PluginClock } from './clock';

export type { PluginNetwork } from './services/plugin-fetch';

export type { OpenedAsset } from './assets/plugin-assets';

export { readManifest as readPluginManifest } from './discovery/manifest';

export { PluginStorage } from './services/storage';
