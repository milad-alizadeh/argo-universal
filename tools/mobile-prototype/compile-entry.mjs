import { createHash } from 'node:crypto';
import fs from 'node:fs';
import Module from 'node:module';
import path from 'node:path';

const cache = path.join(import.meta.dirname, '.local/compiled');

fs.mkdirSync(cache, { recursive: true });

/*
 * The compiled module, kept under the hash of its path and source, so a launch compiles
 * only what changed. The path is in the key because the loader is chosen from it.
 */
function compiled(file, esbuild) {
  const source = fs.readFileSync(file, 'utf8');
  const loader = file.endsWith('.ts') ? 'ts' : 'tsx';

  const key = createHash('sha256')
    .update(esbuild.version + loader + '\0' + source)
    .digest('hex');

  const kept = path.join(cache, key + '.js');

  if (fs.existsSync(kept)) return fs.readFileSync(kept, 'utf8');

  const { code } = esbuild.transformSync(source, {
    loader,
    format: 'cjs',
    jsx: 'automatic',
    target: 'node24',
  });

  // Renamed into place, so another launch never reads half a file.
  const partial = kept + '.' + process.pid;

  fs.writeFileSync(partial, code);
  fs.renameSync(partial, kept);

  return code;
}

export function entryCompiler(workspace, esbuild) {
  function compile(mod, file) {
    console.error('source', path.relative(workspace, file));
    mod._compile(compiled(file, esbuild), file);
  }

  function standalone(file) {
    const mod = new Module(file);
    mod.filename = file;
    compile(mod, file);

    return mod.exports;
  }

  return { compile, standalone };
}
