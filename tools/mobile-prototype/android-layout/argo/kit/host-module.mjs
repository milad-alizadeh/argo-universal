import fs from 'node:fs';
import Module from 'node:module';
import path from 'node:path';

// Metro's choice among a module's platform files, for a published CommonJS build.
const endings = [
  '.android.js',
  '.native.js',
  '.js',
  '/index.android.js',
  '/index.native.js',
  '/index.js',
];

function resolve(id, from) {
  const base = path.resolve(path.dirname(from), id);

  for (const ending of endings)
    if (fs.existsSync(base + ending)) return base + ending;

  if (fs.existsSync(base) && fs.statSync(base).isFile()) return base;
  throw new Error('Missing ' + id + ' from ' + from);
}

const plain = (file) => fs.readFileSync(file, 'utf8');

/*
 * Runs a published CommonJS file of a library as written. An import named in the bindings is
 * the host's; a relative one is the library's own file, run the same way; any other stops the run.
 * Files that share `loaded` share their modules. `replaced` gives the host's module for a file of the library, or undefined. `read` gives a file's CommonJS source, for a library published as something else.
 */
export function hostModule(
  file,
  bindings,
  { read = plain, loaded = new Map(), replaced = () => {} } = {},
) {
  if (loaded.has(file)) return loaded.get(file).exports;

  const module = new Module(file);

  module.filename = file;
  loaded.set(file, module);
  module.require = (id) => {
    if (Object.hasOwn(bindings, id)) return bindings[id];

    if (!id.startsWith('.'))
      throw new Error('No host binding for ' + id + ' in ' + file);

    const found = resolve(id, file);

    return (
      replaced(found) ?? hostModule(found, bindings, { read, loaded, replaced })
    );
  };

  console.error('source', file.slice(file.lastIndexOf('/node_modules/') + 14));
  module._compile(read(file), file);

  return module.exports;
}
