// Learn more https://docs.expo.io/guides/customizing-metro
const path = require('node:path');

// Metro-specific wrapper, not the generator's entry-swap one: Storybook renders in the (dev)/storybook route (ADR 0010).
const {
  withStorybook,
} = require('@storybook/react-native/metro/withStorybook');

const { getDefaultConfig } = require('expo/metro-config');

const { withUniwindConfig } = require('uniwind/metro');

/** @import { MetroConfig } from 'expo/metro-config' */
/** @type {MetroConfig} */
const config = getDefaultConfig(__dirname);

/*
 * Expo embeds absolute file URLs in DOM components. Metro keys transforms by relative path,
 * so another Checkout could otherwise supply a Terminal pointing at a deleted worktree.
 */
config.cacheVersion = `${config.cacheVersion}:${config.projectRoot}`;

// `build:profiling`: a production web build whose Profiler still reports timings, which plain react-dom/client strips.
const profiling = process.env.ARGO_PROFILING_BUILD === '1';

const isWebRoot = (moduleName, platform) =>
  profiling && platform === 'web' && moduleName === 'react-dom/client';

// #primitives/<group>/<name> is that folder's index; its extensionless relative imports let Metro choose each platform's drawing.
const withoutAlias = (moduleName) =>
  moduleName.startsWith('#primitives/')
    ? path.resolve(
        __dirname,
        '../../packages/kit/src/primitives',
        moduleName.slice('#primitives/'.length),
        'index',
      )
    : moduleName;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const mobile = platform === 'ios' || platform === 'android';

  // Only mobile development bundles need to load the battery feature.
  if (moduleName === '@/lib/dev-screen-awake' && (!mobile || !context.dev)) {
    return { type: 'empty' };
  }

  // Replace only Expo's unconditional dev lock. App and media imports still use the native module.
  if (
    mobile &&
    moduleName === 'expo-keep-awake' &&
    /[/\\]expo[/\\](src|build)[/\\]launch[/\\]withDevTools(\.ios)?\.[jt]sx?$/.test(
      context.originModulePath,
    )
  ) {
    return {
      type: 'sourceFile',
      filePath: require.resolve('./src/lib/expo-dev-wake-lock-stub.js'),
    };
  }

  return context.resolveRequest(
    context,
    isWebRoot(moduleName, platform)
      ? 'react-dom/profiling'
      : withoutAlias(moduleName),
    platform,
  );
};

// A logo SVG imports as a react-native-svg component on every platform, so `Icon` draws it with one renderer (ADR-0019).
config.transformer.babelTransformerPath =
  require.resolve('react-native-svg-transformer/expo');

config.resolver.assetExts = config.resolver.assetExts.filter(
  (extension) => extension !== 'svg',
);

config.resolver.sourceExts = [...config.resolver.sourceExts, 'svg'];

// Production bundles stub Storybook out; configPath must be absolute for the stub to match.
const storybookConfig = withStorybook(config, {
  enabled: process.env.NODE_ENV !== 'production',
  configPath: path.resolve(__dirname, '.rnstorybook'),
});

// Other wrappers go inside; withUniwindConfig must stay outermost.
module.exports = withUniwindConfig(storybookConfig, {
  cssEntryFile: './global.css',
  dtsFile: './src/uniwind-types.d.ts',
});
