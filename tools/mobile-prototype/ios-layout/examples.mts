// Draws the examples in Controls.swift on the host and compares each with the picture that
// reference.mts took on a leased Simulator. Usage: node examples.mts [light|dark]... [kind]...
// With --marks it also writes where each pair differs.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { closeCompositor, drawExample, out, systemRows } from '../ios.mts';
import { compareFiles } from '../picture.mts';

export const kinds = [
  'list',
  'menu',
  'context',
  'alert',
  'actions',
  'sheet',
  'wheel',
  'dates',
  'fields',
  'bars',
  'keyboard',
];

const words = process.argv.slice(2);
const marks = words.includes('--marks');
const schemes = (['light', 'dark'] as const).filter((scheme) =>
  words.includes(scheme),
);
const chosen = words.filter((word) => kinds.includes(word));

for (const scheme of schemes.length ? schemes : (['light', 'dark'] as const)) {
  for (const kind of chosen.length ? chosen : kinds) {
    const name = `${kind}-${scheme}`;
    try {
      const ours = await drawExample(kind, scheme);
      const real = join(out, 'reference', `${name}.png`);
      if (!existsSync(real)) {
        console.log(`${name.padEnd(16)} drawn; no reference picture`);
        continue;
      }
      const result = compareFiles(
        real,
        ours,
        systemRows,
        marks ? join(out, `${name}.marks.png`) : undefined,
      );
      console.log(
        `${name.padEnd(16)} ${result.share.toFixed(3).padStart(6)}%   average ${result.average.toFixed(3)} of 255`,
      );
    } catch (error) {
      console.log(
        `${name.padEnd(16)} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      process.exitCode = 1;
    }
  }
}
await closeCompositor();
