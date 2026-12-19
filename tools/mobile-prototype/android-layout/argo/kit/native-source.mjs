import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { hostModule } from './host-module.mjs';

const root = path.resolve(import.meta.dirname, '../../../../..');

const cache = path.resolve(import.meta.dirname, '../../../.local/compiled');

const app = createRequire(root + '/apps/universal-app/package.json');

const native = path.dirname(app.resolve('react-native/package.json'));

const fromNative = createRequire(native + '/package.json');

const preset = '@react-native/babel-preset';

// A package of the workspace's own store.
function tool(name) {
  const store = root + '/node_modules/.pnpm';
  const prefix = name.replace('/', '+') + '@';
  const found = fs.readdirSync(store).find((entry) => entry.startsWith(prefix));

  if (!found) throw new Error('Missing ' + prefix);

  return createRequire(store + '/' + found + '/node_modules/').resolve(name);
}

// React Native's file through its own Babel preset, as the app's release bundle has it.
function transformed(source, file) {
  const own = tool(preset);
  const babel = createRequire(own)(tool('@babel/core'));

  return babel.transformSync(source, {
    filename: file,
    babelrc: false,
    configFile: false,
    presets: [[own, { dev: false, enableBabelRuntime: false }]],
  }).code;
}

// A source file as CommonJS, kept under the hash of its source.
function read(file) {
  const source = fs.readFileSync(file, 'utf8');
  const hash = createHash('sha256').update(source).digest('hex');
  const kept = path.join(cache, 'native-' + hash + '.js');

  if (fs.existsSync(kept)) return fs.readFileSync(kept, 'utf8');

  const code = transformed(source, file);

  fs.writeFileSync(kept + '.' + process.pid, code);
  fs.renameSync(kept + '.' + process.pid, kept);

  return code;
}

const normalizeColors = '@react-native/normalize-colors';

const Platform = {
  default: {
    OS: 'android',
    select: (choices) => choices.android ?? choices.native ?? choices.default,
  },
  __esModule: true,
};

const shared = {
  'memoize-one': fromNative('memoize-one'),
  invariant: fromNative('invariant'),
  nullthrows: fromNative('nullthrows'),
  [normalizeColors]: fromNative(normalizeColors),
  '../Utilities/Platform': Platform,
  '../../Utilities/Platform': Platform,
};

/*
 * Runs one of React Native's own JavaScript files, with the bindings in place of what it
 * imports from the native side. Calls that share `loaded` share its modules.
 */
export const nativeSource = (file, bindings, loaded = new Map()) =>
  hostModule(
    path.join(native, 'Libraries', file),
    { ...shared, ...bindings },
    { read, loaded },
  );

/*
 * The same for a file that imports much of React Native: `files` names the host's modules by their
 * path in the package, whichever folder imports them. Calls of the function given share modules.
 */
export function nativeFiles(files, bindings) {
  const loaded = new Map();

  const replaced = (file) =>
    files[path.relative(native, file).replace(/(\.android)?\.js$/, '')];

  return (file) =>
    hostModule(
      path.join(native, 'Libraries', file),
      { ...shared, ...bindings },
      { read, loaded, replaced },
    );
}
