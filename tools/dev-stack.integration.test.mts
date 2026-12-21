import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { z } from 'zod';

const RootPackage = z.object({ scripts: z.object({ dev: z.string() }) });

const devScript = (): string =>
  RootPackage.parse(
    JSON.parse(
      readFileSync(
        fileURLToPath(new URL('../package.json', import.meta.url)),
        'utf8',
      ),
    ),
  ).scripts.dev;

/*
 * `turbo run dev` cancels the whole run as soon as one of its tasks exits, and it cancels the survivors with SIGINT,
 * which stops the Server's Supervisor exactly as a Ctrl-C would. Several Agents share this Mac and kill Metro by
 * name (`pkill -f 'expo start'`), and the App's dev task answers to that name, so without `--continue` one Agent's
 * stray kill takes the Server, and every Session on it, down with Metro. Ctrl-C still stops the whole stack: the
 * terminal signals the process group, which `--continue` has no say over.
 */
it('leaves the rest of the dev stack running when one task is killed', () => {
  expect(devScript()).toContain('--continue');
});
