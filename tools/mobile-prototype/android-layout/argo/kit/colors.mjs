import { createRequire } from 'node:module';
import path from 'node:path';

const app = createRequire(
  path.resolve(
    import.meta.dirname,
    '../../../../../apps/universal-app/package.json',
  ),
);

// React Native's own colour parser, loaded before the bridge guards require.
export const normalize = createRequire(
  app.resolve('react-native/package.json'),
)('@react-native/normalize-colors');

// React Native sends Android a signed 0xAARRGGBB integer.
export function androidColor(value) {
  const rgba = normalize(value);

  if (rgba == null) throw new Error('Unsupported colour ' + value);

  return (rgba >>> 8) | ((rgba & 0xff) << 24) | 0;
}
