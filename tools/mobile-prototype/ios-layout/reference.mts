// Takes the same pictures of the examples on a real Simulator. Pass only the UDID that Argo's
// simulator.lease returned: node reference.mts <udid> <light|dark> <kind>...
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { out } from '../ios.mts';

const app = 'local.phone.Reference';
const pictures = join(out, 'reference');
const [device, scheme, ...kinds] = process.argv.slice(2);
if (!device || !scheme || !kinds.length)
  throw new Error('usage: reference.mts <udid> <light|dark> <kind>...');

const simctl = (...words: string[]): void =>
  void execFileSync('xcrun', ['simctl', ...words], { stdio: 'ignore' });

mkdirSync(pictures, { recursive: true });
simctl('install', device, join(out, 'Reference.app'));
for (const kind of kinds) {
  simctl(
    'launch',
    '--terminate-running-process',
    device,
    app,
    '-kind',
    kind,
    '-dark',
    scheme === 'dark' ? 'YES' : 'NO',
  );
  // The home bar shows for about two seconds after an app opens; wait until it has gone.
  await sleep(4000);
  simctl(
    'io',
    device,
    'screenshot',
    '--type=png',
    join(pictures, `${kind}-${scheme}.png`),
  );
}
simctl('terminate', device, app);
simctl('uninstall', device, app);
