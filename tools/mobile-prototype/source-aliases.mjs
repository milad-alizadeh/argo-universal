/** The source files behind the imports the prototype's own pages make, by import name. */
export function sourceAliases({ app, client, source, expoUi }) {
  const screen = client + '/screens/settings/composer/';
  const android = process.env.ANDROID_SCENE;
  const activity = process.env.PROBE_ARGO_ACTIVITY === '1';

  return {
    '@repo/kit/primitives/fields/code-field':
      source + '/packages/kit/src/primitives/fields/code-field/code-field.tsx',
    '@expo/ui':
      expoUi +
      (android
        ? '/universal/Switch/index.android.tsx'
        : '/universal/Switch/index.ios.tsx'),
    '@expo/ui/jetpack-compose': expoUi + '/jetpack-compose/Switch/index.tsx',
    '@expo/ui/swift-ui': expoUi + '/swift-ui/Toggle/index.tsx',
    './scan-camera':
      client + '/screens/settings/servers/add/scan-camera.native',
    '@probe/band': client + '/features/frame/scaffold/band-capsule',
    '@repo/kit/primitives/content/liquid-glass':
      source +
      '/packages/kit/src/primitives/content/liquid-glass/liquid-glass.ios',
    '@/lib/pair-link': app + '/src/lib/pair-link',
    '@/navigation/reachable-routes': app + '/src/navigation/reachable-routes',
    '@repo/contracts/product-identity':
      source + '/packages/contracts/src/product-identity',
    '@repo/contracts': source + '/packages/contracts/src/devices/pairing',
    AddServerScreen: client + '/screens/settings/servers/add/add-server-screen',
    ComposerDetailScreen: screen + 'composer-detail-screen',
    '#features/settings':
      client + '/features/settings/stores/follow-up-suggestions',
    '#features/composer': client + '/features/composer/utils/status',
    '@/navigation/root-navigation-host':
      app + '/src/navigation/root-navigation-host' + (activity ? '' : '.ios'),
    './native-frame': app + '/src/navigation/native-frame',
    './ipad-split-view': app + '/src/navigation/ipad-split-view',
    FieldToggle:
      source + '/packages/kit/src/primitives/fields/field-toggle/field-toggle',
  };
}
