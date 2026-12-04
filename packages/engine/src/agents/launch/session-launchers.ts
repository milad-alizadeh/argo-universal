import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { productCompatibility } from '@repo/contracts/product-identity';
import { quote, replaceFile } from '../../lib/launcher-file';
import { writePiLauncher } from './pi-launcher';

// The Server's Node can be bundled or absent from the Project login shell's PATH.
const cliLauncher = (cliEntry: string): string => `#!/bin/sh
exec ${quote(process.execPath)} ${quote(cliEntry)} "$@"
`;

export function writeCliLauncher(home: string, cliEntry: string): string {
  const directory = join(home, 'cli', 'bin');
  mkdirSync(directory, { recursive: true });

  replaceFile(directory, {
    name: productCompatibility.command,
    content: cliLauncher(cliEntry),
    mode: 0o755,
  });
  writePiLauncher(directory);

  return directory;
}
