// One short use of Argo, for the JDK to record what a launch loads: open, push, dialog, Back.
// launch-cache.sh runs it with PROBE_AOT=record; the JDK writes the cache as the host exits.
import { AndroidPhone } from '../../android.mts';
import { centre } from '../../protocol.mts';

const phone = await AndroidPhone.launch();
try {
  for (const name of [
    'button.composer',
    'button.auto-compact',
    'button.cancel',
  ]) {
    const at = centre(await phone.find(name, 30));
    await phone.touch(at, at, 0.06);
  }
  await phone.find('button.auto-compact', 30);
  await phone.back();
  await phone.find('button.composer', 30);
} finally {
  await phone.close();
}
