// Compares Argo's pages on the Android host with pictures of the same revision's release build in
// an Android emulator (API 37, 786 x 1704), kept in .local/device. Prints the share of pixels that
// differ by more than 12 of 255. Rows left out hold the system bars, or test data that differed
// between the two runs (the Server's name, one switch). Usage: node android-layout/compare.mts
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AndroidPhone } from '../android.mts';
import { compareFiles } from '../picture.mts';
import { centre } from '../protocol.mts';

const here = dirname(fileURLToPath(import.meta.url));
const device = join(here, '..', '.local', 'device');
const out = join(here, '..', '.local', 'android-compare');
mkdirSync(out, { recursive: true });
const bars = 48;

type Page = {
  name: string;
  open?: string;
  real: string;
  top?: number;
  bottom?: number;
};
const light: Page[] = [
  { name: 'settings', real: 'settings.png', bottom: 404 },
  {
    name: 'accounts',
    open: 'button.accounts',
    real: 'pages/settings-accounts.png',
  },
  { name: 'composer', open: 'button.composer', real: 'composer.png', top: 340 },
  {
    name: 'conversation',
    open: 'button.conversation',
    real: 'pages/settings-conversation.png',
  },
  {
    name: 'agent-access',
    open: 'button.agent-access',
    real: 'pages/settings-agent-access.png',
  },
];
const dark: Page[] = [
  { name: 'settings', real: 'settings-dark.png', bottom: 404 },
  {
    name: 'composer',
    open: 'button.composer',
    real: 'composer-dark.png',
    top: 340,
  },
];

/** Waits until the app has drawn nothing new for a while. */
async function still(phone: AndroidPhone): Promise<void> {
  while (await phone.nextFrame(700)) continue;
}

let worst = 0;
for (const [scheme, pages] of [
  ['light', light],
  ['dark', dark],
] as const) {
  const phone = await AndroidPhone.launch({ scheme });
  try {
    await phone.find('button.composer', 60);
    for (const page of pages) {
      if (page.open) {
        const at = centre(await phone.find(page.open, 20));
        await phone.touch(at, at, 0.06);
        await phone.find('back', 20);
      }
      await still(phone);
      const ours = join(out, `${page.name}-${scheme}.png`);
      await phone.picture(ours);
      const real = join(device, page.real);
      if (existsSync(real)) {
        const { share } = compareFiles(
          real,
          ours,
          { top: page.top ?? bars, bottom: page.bottom ?? bars },
          join(out, `${page.name}-${scheme}-marks.png`),
        );
        worst = Math.max(worst, share);
        console.log(`${page.name} ${scheme} ${share.toFixed(3)}%`);
      } else console.log(`${page.name} ${scheme}: no reference ${page.real}`);
      if (page.open) {
        await phone.back();
        await phone.find('button.composer', 20);
      }
    }
  } finally {
    await phone.close();
  }
}
process.exitCode = worst > 0.5 ? 1 : 0;
