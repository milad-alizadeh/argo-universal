// Walks Argo's real iOS build through its own menus, alert and sheet, by touch, and saves a
// picture of each. Needs the pair-local Run, the ios-prototype Run and a paired home (README).
// Usage: node walk.mts <App.app/Argo> <home> <dev server port> <picture folder>
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { closeCompositor, IosPhone } from '../ios.mts';
import type { Pair } from '../protocol.mts';

const outside: Pair = [201, 780];
type Step = { tap: string } | { at: Pair } | { drag: Pair } | { wait: string };

// What to do, the control that shows the next screen has come, and the picture's name.
const steps: [Step, string, string?][] = [
  [{ wait: 'Filter Sessions' }, 'Search Sessions', 'sessions'],
  [{ tap: 'Filter Sessions' }, 'One list', 'filter-menu'],
  [{ at: outside }, 'Open navigation'],
  [{ tap: 'Open navigation' }, 'Scheduled', 'drawer'],
  [{ tap: 'Settings' }, 'Agent access', 'settings'],
  [{ drag: [700, 300] }, 'Appearance,*'],
  [{ tap: 'Appearance,*' }, 'System', 'appearance-menu'],
  [{ at: outside }, 'Appearance,*'],
  [{ drag: [300, 760] }, 'Agent access'],
  [{ tap: 'Servers,*' }, 'Add a Server', 'servers'],
  [{ tap: 'Connected' }, 'Unpair', 'server'],
  [{ tap: 'Unpair' }, 'Cancel', 'unpair-alert'],
  [{ tap: 'Cancel' }, 'Unpair'],
  [{ tap: 'Back' }, 'Add a Server'],
  [{ tap: 'Back' }, 'Agent access'],
  [{ tap: 'Open navigation' }, 'Scheduled'],
  [{ tap: 'Sessions' }, 'Filter Sessions'],
  [{ tap: 'New Session' }, 'Attach', 'new-session'],
  [{ tap: 'Attach' }, 'Camera', 'attach-sheet'],
];

const [app, home, port, pictures] = process.argv.slice(2);
if (!app || !home || !port || !pictures)
  throw new Error('usage: walk.mts <app> <home> <port> <pictures>');
mkdirSync(pictures, { recursive: true });
const link = `exp+argo://expo-development-client/?url=${encodeURIComponent(`http://localhost:${port}`)}`;
const phone = await IosPhone.launch(app, home, link);
try {
  for (const [step, arrived, name] of steps) {
    if ('wait' in step) await phone.find(step.wait, 200);
    if ('at' in step) await phone.touch(step.at, step.at, 0.06);
    if ('drag' in step)
      await phone.touch([201, step.drag[0]], [201, step.drag[1]], 0.25);
    if ('tap' in step) {
      const at = await phone.place(step.tap, 30);
      await phone.touch(at, at, 0.06);
    }
    await phone.find(arrived, 60);
    if (!name) continue;
    await phone.picture(join(pictures, `${name}.png`));
    console.log(name);
  }
} finally {
  await phone.close();
  await closeCompositor();
}
