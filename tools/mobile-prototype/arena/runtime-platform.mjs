import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';

const load = createRequire(import.meta.url);

const android = process.env.PROBE_ANDROID_STATE === '1';

export function runtimePlatform(requireLocal = load) {
  if (!android)
    return {
      OS: 'ios',
      select: (o) => o.ios ?? o.native ?? o.default,
      constants: { reactNativeVersion: { major: 0, minor: 86, patch: 0 } },
    };

  const exports = {};
  requireLocal('./.local/lifecycle/Platform.android.cjs')((name) => {
    if (name !== './NativePlatformConstantsAndroid')
      throw new Error('Unsupported Android platform import ' + name);

    return { getConstants: () => getConstants(requireLocal) };
  }, exports);

  const platform = exports.default;
  console.error(
    'source Platform.android',
    platform.OS,
    platform.Version,
    platform.constants.Release,
  );

  return platform;
}

function getConstants(requireLocal) {
  const path =
    homedir() + '/Library/Android/sdk/platforms/android-36/build.prop';

  const props = readFileSync(path, 'utf8');
  const Version = Number(/^ro\.build\.version\.sdk=(\d+)$/m.exec(props)?.[1]);
  const Release = /^ro\.build\.version\.release=(.+)$/m.exec(props)?.[1];

  if (Version !== 36 || !Release)
    throw new Error('Missing Android SDK metadata');
  const version = {};
  requireLocal('./.local/lifecycle/ReactNativeVersion.cjs')((name) => {
    throw new Error('Unknown RN version dependency ' + name);
  }, version);

  return {
    Version,
    Release,
    uiMode: 'normal',
    isTesting: false,
    reactNativeVersion: version.version,
  };
}

export function sourceVariants(extensions) {
  return extensions.flatMap((ext) => [
    (android ? '.android' : '.ios') + ext,
    '.native' + ext,
    ext,
  ]);
}

export function initialProps(name) {
  if (!android) return;
  const launch = JSON.parse(process.env.PROBE_ACTIVITY_OPTIONS);

  if (launch.name !== name)
    throw new Error('Activity and AppRegistry disagree');
  console.error(
    'source Android root props',
    name,
    Object.keys(launch.props).join(','),
  );

  return launch.props;
}
