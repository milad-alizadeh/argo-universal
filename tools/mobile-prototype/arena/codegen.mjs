import Module from 'node:module';
import path from 'node:path';
import { registerScreens } from '../fabric.mjs';
import { screenSpecs, commands } from './specs.mjs';

// Run Arena's RN runtime fallback. Only existing Fabric hosts may resolve.
export function codegen({ root, req, shim }) {
  const file = path.join(
    root,
    'node_modules/react-native/Libraries/Utilities/codegenNativeComponent.js',
  );

  const { code } = req('@babel/core').transformFileSync(file, {
    configFile: false,
    babelrc: false,
    plugins: [
      'babel-plugin-syntax-hermes-parser',
      '@babel/plugin-transform-flow-strip-types',
      '@babel/plugin-transform-modules-commonjs',
    ].map((p) => req.resolve(p)),
  });

  const specs = screenSpecs(root, req);
  registerScreens(specs);
  shim['react-native'].codegenNativeCommands = commands;
  const mod = new Module(file);
  mod.require = (name) => {
    if (name.endsWith('/UIManager')) return shim['react-native'].UIManager;

    if (name.endsWith('/requireNativeComponent'))
      return (component) => {
        if (specs.has(component)) {
          console.error('source declaration', component);

          return component;
        }

        if (!shim['react-native'].UIManager.getViewManagerConfig(component))
          throw new Error('No native view manager for ' + component);

        return component;
      };

    throw new Error('Unhandled codegen dependency ' + name);
  };

  mod._compile(code, file);

  return mod.exports.default;
}
