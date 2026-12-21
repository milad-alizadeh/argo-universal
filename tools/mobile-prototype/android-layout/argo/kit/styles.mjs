import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const script = path.join(import.meta.dirname, 'uniwind-compile.mjs');

const cache = path.resolve(import.meta.dirname, '../../../.local/uniwind');

// What the app's CSS names: its entry, the sources it scans and the theme package.
const inputs = [
  'apps/universal-app/global.css',
  'apps/universal-app/src',
  'packages/kit/src',
  'packages/client/src',
  'tooling/uniwind',
];

/*
 * Tailwind's scanner drops its ignore rules for a tree inside a git-ignored folder, and a pinned
 * tree is one. It then reads node_modules too, slowly, and finds classes the app never uses.
 * So a pinned tree is compiled from a copy outside the Checkout.
 */
function mirror(source) {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'argo-styles-'));
  const modules = 'apps/universal-app/node_modules';

  for (const input of inputs)
    fs.cpSync(path.join(source, input), path.join(copy, input), {
      recursive: true,
    });
  fs.mkdirSync(path.join(copy, modules));

  for (const entry of fs.readdirSync(path.join(source, modules)))
    fs.symlinkSync(
      fs.realpathSync(path.join(source, modules, entry)),
      path.join(copy, modules, entry),
    );

  return copy;
}

// Uniwind's compiler is asynchronous, so it runs in a child.
function compile(app, platform) {
  const child = spawnSync(process.execPath, [script, app, platform], {
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  });

  if (child.status !== 0)
    throw new Error('Uniwind did not compile: ' + child.stderr);

  return child.stdout;
}

// Metro embeds the same expression in the bundle: rt => stylesheet.
function write(file, output) {
  const { code, themes } = JSON.parse(output);
  const fingerprint = createHash('sha256').update(code).digest('hex');

  fs.mkdirSync(cache, { recursive: true });
  fs.writeFileSync(
    file,
    'module.exports = { themes: ' +
      JSON.stringify(themes) +
      ", fingerprint: '" +
      fingerprint +
      "', sheet: (rt) => " +
      code +
      ' };\n',
  );
}

// A pinned tree never changes, so its stylesheet is kept by revision.
function pinned(source, platform) {
  const revision = fs.readFileSync(source + '/revision', 'utf8').trim();
  const file = path.join(cache, revision + '-' + platform + '.cjs');

  if (fs.existsSync(file)) return file;
  const copy = mirror(source);

  write(file, compile(copy + '/apps/universal-app', platform));
  fs.rmSync(copy, { recursive: true });

  return file;
}

/*
 * Uniwind's stylesheet for the app, as its Metro transformer builds it: the file of a module
 * that exports the sheet, its themes and its fingerprint.
 */
export function compiledStyles(source, platform) {
  if (fs.existsSync(source + '/revision')) return pinned(source, platform);
  const file = path.join(cache, 'checkout-' + platform + '.cjs');

  write(file, compile(source + '/apps/universal-app', platform));

  return file;
}
