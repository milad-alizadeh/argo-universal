import { chmod, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/*
 * A stand-in for Chrome behind `--remote-debugging-pipe`: one page whose device screen is 400 by 800 at 60, 80 and 786 by 1704
 * pixels. It answers in two pieces, hands over one frame when a video starts and, like Chrome, ends when its pipe does.
 */
const program = `#!${process.execPath}
const { appendFileSync, createReadStream, writeSync } = require('node:fs');
appendFileSync(process.argv[1] + '.log', process.argv.slice(2).join(' ') + '\\n');
const say = (message) => {
  const text = JSON.stringify(message) + '\\0';
  writeSync(4, text.slice(0, 9));
  writeSync(4, text.slice(9));
};
const crash = () => say({ method: 'Inspector.targetCrashed', sessionId: 'on-page', params: {} });
const screen = { box: { x: 60, y: 80, width: 400, height: 800 }, width: 786, height: 1704 };
const answers = {
  'Target.getTargets': () => ({ targetInfos: [{ targetId: 'tab', type: 'tab' }, { targetId: 'page', type: 'page' }] }),
  'Target.attachToTarget': ({ targetId }) => ({ sessionId: 'on-' + targetId }),
  'Page.crash': () => { setTimeout(crash, 5); return {}; },
  'Runtime.evaluate': ({ expression }) => {
    const viewer = /^\\(\\(viewer\\).*\\("([^"]+)"\\)$/s.exec(expression)?.[1];
    if (viewer) {
      const payload = JSON.stringify({ viewer, keyframe: true, width: 786, height: 1704, data: 'AQ==' });
      setTimeout(() => say({ method: 'Runtime.bindingCalled', sessionId: 'on-page', params: { name: 'argoFrame', payload } }), 5);
    }
    return { result: { value: screen } };
  },
};
const input = createReadStream(null, { fd: 3, encoding: 'utf8' });
let rest = '';
input.on('data', (text) => {
  const messages = (rest + text).split('\\0');
  rest = messages.pop();
  for (const message of messages) {
    const { id, method, params, sessionId } = JSON.parse(message);
    say({ id, sessionId, result: answers[method]?.(params) ?? {} });
  }
});
input.on('end', () => process.exit(0));
input.on('error', () => process.exit(0));
`;

// Writes the browser into a folder and returns its path. Beside it, \x keeps the arguments of each start.
export async function writeFakeBrowser(folder: string): Promise<string> {
  const path = join(folder, 'browser');

  await writeFile(path, program);
  await chmod(path, 0o755);

  return path;
}
