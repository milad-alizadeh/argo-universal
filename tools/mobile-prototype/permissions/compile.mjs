import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(
  path.resolve('../../packages/contracts/package.json'),
);

const esbuild = require('esbuild');

for (const file of process.argv.slice(2)) {
  const { code } = esbuild.transformSync(fs.readFileSync(file, 'utf8'), {
    loader: file.endsWith('.tsx') ? 'tsx' : 'ts',
    jsx: 'automatic',
    format: 'cjs',
  });

  fs.writeFileSync(
    '.local/permissions/' + path.basename(file) + '.cjs',
    'module.exports = (module, exports, require) => {\n' + code + '\n};\n',
  );
}
