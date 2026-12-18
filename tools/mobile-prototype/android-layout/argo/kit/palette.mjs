import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { normalize } from './colors.mjs';

const prototype = path.resolve(import.meta.dirname, '../../..');

const cache = prototype + '/.local/android-compose/palettes.json';

const seeded = fs.existsSync(cache) ? JSON.parse(fs.readFileSync(cache)) : {};

// Runs Expo UI's own palette code in a Compose peer for one seed and scheme.
function ask(seed, scheme) {
  const argb = '#' + seed.slice(7) + seed.slice(1, 7);

  const peer = spawnSync(
    '/bin/bash',
    [prototype + '/android-layout/compose/build.sh', '--run'],
    {
      cwd: prototype,
      input: 'colors ' + argb + ' ' + scheme + '\n',
      encoding: 'utf8',
    },
  );

  const reply = peer.stdout.split('\n').find((line) => line.startsWith('{'));

  if (!reply) throw new Error('No palette from the Compose peer');

  return JSON.parse(reply);
}

// ExpoUIModule.getMaterialColors. Each answer is kept in .local.
export function materialColors(options) {
  const rgba = normalize(options?.seedColor);

  if (rgba == null)
    throw new Error('Layoutlib has no dynamic colours; a seed is required');
  const seed = '#' + rgba.toString(16).padStart(8, '0');
  const key = options.scheme + ':' + seed;

  if (!seeded[key]) {
    seeded[key] = ask(seed, options.scheme);
    fs.writeFileSync(cache, JSON.stringify(seeded));
  }

  return seeded[key];
}
