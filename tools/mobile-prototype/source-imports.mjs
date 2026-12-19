import fs from 'node:fs';
import path from 'node:path';
import { hole } from './android-layout/argo/kit/hosts.mjs';
import { platformFile } from './android-layout/argo/kit/resolve.mjs';

// Plain JavaScript published only for `import`, which a CommonJS lookup does not find: its file.
const modules = {
  'beautiful-mermaid': 'contracts/node_modules/beautiful-mermaid/dist/index.js',
};

// The names a feature's index.ts exports, each with the file it comes from.
function exportsOf(index) {
  const names = new Map();

  for (const [, list, from] of fs
    .readFileSync(index, 'utf8')
    .matchAll(/export (?!type )\{([^}]*)\} from '([^']+)'/g))
    for (const entry of list.split(',')) {
      const [name, shown = name] = entry.trim().split(/ as /);

      if (name && !name.startsWith('type ')) names.set(shown, [name, from]);
    }

  return names;
}

// Each feature's exports, loaded one by one on first use. A binding for the same name wins.
function featureImports({ load, client, kitFile, bindings }) {
  const features = new Map();

  return function feature(id) {
    const bound = bindings[id];

    if (features.get(id)?.bound === bound && features.has(id))
      return features.get(id).module;

    const folder = client + '/features/' + id.slice('#features/'.length);
    const module = {};

    for (const [shown, [name, from]] of exportsOf(folder + '/index.ts'))
      Object.defineProperty(module, shown, {
        enumerable: true,
        get: () => {
          if (bound && shown in bound) return bound[shown];

          return load(
            from.startsWith('.')
              ? platformFile(path.resolve(folder, from))
              : kitFile(from),
          )[name];
        },
      });

    for (const name of Object.keys(bound ?? {}))
      if (!(name in module))
        Object.defineProperty(module, name, {
          enumerable: true,
          get: () => bound[name],
        });

    features.set(id, { bound, module });

    return module;
  };
}

const db = path.resolve(import.meta.dirname, '../../packages/db');

const schemas = JSON.parse(
  fs.readFileSync(db + '/package.json', 'utf8'),
).imports;

const schema = (id) =>
  path.join(db, id.startsWith('#') ? schemas[id] : 'src/schema.ts');

/*
 * The app's own imports, by its packages' import maps, for a page no binding was written for. A
 * feature's exports load one by one on first use, so a page brings in only the native modules it
 * reads. A binding the prototype gives for the same feature wins.
 */
export function sourceImports({ load, source, kit, bindings }) {
  const client = source + '/packages/client/src';

  const { exports: contracts, imports: internal = {} } = JSON.parse(
    fs.readFileSync(source + '/packages/contracts/package.json', 'utf8'),
  );

  // As the kit's package exports say: a primitive is its folder's index.
  const kitFile = (id) =>
    platformFile(
      path.join(path.dirname(kit.primitives), id.slice('@repo/kit/'.length)) +
        (id.startsWith('@repo/kit/primitives/') ? '/index' : ''),
    );

  function file(id) {
    if (id.startsWith('@repo/kit/')) return kitFile(id);

    if (id.startsWith('@/'))
      return platformFile(source + '/apps/universal-app/src/' + id.slice(2));

    if (id.startsWith('#kit-symbols/'))
      return platformFile(source + '/packages/contracts/src/' + id.slice(1));

    // Beside the snapshot, which pin.sh checks it against: the words the contracts are built from.
    if (id === '@repo/db/schema' || id.startsWith('#schema-'))
      return schema(id);

    if (id.startsWith('#lib/product/'))
      return platformFile(client + '/' + id.slice(1));

    const target = id.startsWith('@repo/contracts/')
      ? contracts['./' + id.slice(16)]
      : internal[id];

    return target ? source + '/packages/contracts/' + target : null;
  }

  const feature = featureImports({ load, client, kitFile, bindings });

  return {
    feature,
    // A client file's neighbour, by Metro's choice for an Android phone.
    neighbour: (id, parent) =>
      id.startsWith('.') && parent.startsWith(client + '/')
        ? platformFile(path.resolve(path.dirname(parent), id))
        : null,
    load(id) {
      if (id.startsWith('#features/')) return feature(id);

      // Plain JavaScript libraries run as installed for the client.
      if (/^@(tanstack|trpc)\//.test(id))
        return load(load.resolve(id, { paths: [client] }));

      if (Object.hasOwn(modules, id))
        return load(source + '/packages/' + modules[id]);

      if (id.startsWith('drizzle-orm'))
        return load(load.resolve(id, { paths: [db] }));
      const found = file(id);

      if (found) return load(found);

      // A native module a page names but may never use: using it stops the run.
      return /^expo-[a-z-]+$/.test(id) ? hole(id) : null;
    },
  };
}
