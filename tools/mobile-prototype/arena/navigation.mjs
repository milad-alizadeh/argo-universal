import Module from 'node:module';
import path from 'node:path';
import { codegen } from './codegen.mjs';
import { sourceVariants } from './runtime-platform.mjs';

// Resolve Metro's native variants, including the extensionless NativeStackView.
export function navigation({ root, esbuild, req, shim }) {
  shim['react-native'].codegenNativeComponent = codegen({ root, req, shim });

  const output = esbuild.buildSync({
    stdin: {
      contents:
        "export * as tabs from '@react-navigation/bottom-tabs'; export * as unstable from '@react-navigation/bottom-tabs/unstable'; export * as navigation from '@react-navigation/native'; export * as stack from '@react-navigation/native-stack';",
      resolveDir: root,
    },
    define: { __DEV__: 'false' },
    bundle: true,
    format: 'cjs',
    platform: 'neutral',
    mainFields: ['module', 'main'],
    conditions: ['react-native'],
    external: [
      '@react-native-masked-view/masked-view',
      'react',
      'react-native',
      'react-native-safe-area-context',
      'react-native-gesture-handler',
      'react-native-reanimated',
    ],
    resolveExtensions: [...sourceVariants(['.js']), '.json'],
    write: false,
    metafile: true,
    loader: { '.png': 'empty' },
  });

  if (
    !Object.keys(output.metafile.inputs).some((p) =>
      p.endsWith('NativeStackView.native.js'),
    )
  )
    throw new Error('native stack not resolved');

  return instantiate({ root, req, shim, output });
}

function instantiate({ root, req, shim, output }) {
  const mod = new Module('navigation');
  mod.require = (name) => {
    if (name === 'react-native/Libraries/ReactNative/AppContainer')
      return () => {
        throw new Error('Debug container unsupported');
      };

    if (name === 'react' || name === 'react/jsx-runtime') return req(name);

    if (
      name ===
      'react-native/Libraries/Components/View/ReactNativeStyleAttributes'
    )
      return { fontFamily: true };

    if (Object.hasOwn(shim, name)) return shim[name];
    throw new Error('Navigation requires ' + name);
  };

  mod._compile(output.outputFiles[0].text, path.join(root, 'navigation.cjs'));

  return mod.exports;
}
