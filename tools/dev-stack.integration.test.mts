import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { z } from 'zod';

const rootPackage = z.object({ scripts: z.object({ dev: z.string() }) });

const devScript = (): string =>
  rootPackage.parse(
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
 * name (`pkill -f 'expo start'`), and the App's dev task answers to that name, so without this one Agent's stray
 * kill takes the Server, and every Session on it, down with Metro.
 *
 * `dependencies-successful` rather than `always`, which would start the dev tasks even when `generate:plugin-kit`,
 * which `dev` depends on, has failed. Ctrl-C still stops the whole stack either way: the terminal signals the
 * process group, which `--continue` has no say over.
 */
it('leaves the rest of the dev stack running when one task is killed', () => {
  expect(devScript()).toContain('--continue=dependencies-successful');
});
