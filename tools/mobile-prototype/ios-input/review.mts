import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng } from '../picture.mts';

const root = process.argv[2] ?? '';
if (!root) throw Error('Pass a trial directory');
const read = (name: string) => readFileSync(join(root, name), 'utf8');
const log = read('app.log');
assert.doesNotMatch(
  log,
  /Unbalanced calls to begin\/end appearance transitions/,
);
assert.deepEqual(
  log.match(/input: (?:attached RNSNavigationController 2|dismissed)/g),
  [
    'input: attached RNSNavigationController 2',
    'input: dismissed',
    'input: attached RNSNavigationController 2',
  ],
);
type Motion = {
  events: [number, string, number, boolean][];
  positions: [number, number][];
};
function check(direction: 'push' | 'back', file: string = direction) {
  const { events, positions } = JSON.parse(read(file + '.json')) as Motion;
  assert.equal(events.length, 4);
  const ids = ['Appear', 'Disappear'].map((kind) => {
    const will = events.find((e) => e[1] === 'viewWill' + kind + ':');
    const did = events.find((e) => e[1] === 'viewDid' + kind + ':');
    assert.ok(
      will &&
        did &&
        will[3] &&
        did[3] &&
        will[2] === did[2] &&
        will[0] < did[0],
      direction + ' ' + kind + ' must animate',
    );
    return will[2];
  });
  assert.notEqual(ids[0], ids[1]);
  const x = positions.map((p) => p[1]);
  const dx = x.at(-1)! - x[0]!;
  assert.ok(
    new Set(x.map(Math.round)).size >= 4 &&
      dx * (direction === 'push' ? -1 : 1) > 300,
    direction + ' travel',
  );
  return {
    ids,
    dx,
    samples: x.length,
    lifecycleMs: events[3]![0] - events[0]![0],
  };
}
const push = check('push'),
  back = check('back');
function verifySwitch() {
  const leave = check('back', 'leave'),
    reenter = check('push', 'reenter');
  assert.deepEqual(push.ids, [...leave.ids].reverse());
  assert.deepEqual(reenter.ids, [...back.ids].reverse());
  assert.equal(push.ids[1], reenter.ids[1]);
  const toggle = JSON.parse(read('toggle.json')),
    restore = JSON.parse(read('restore.json'));
  assert.ok(['accessibility', 'touch'].includes(toggle.mode));
  assert.equal(toggle.mode, restore.mode);
  assert.equal(toggle.initial, restore.expected);
  assert.equal(toggle.expected, restore.initial);
  for (const row of [toggle, restore]) {
    assert.equal(typeof row.initial, 'boolean');
    assert.equal(row.expected, !row.initial);
    assert.equal(row.after.on, row.expected);
    assert.ok([row.ack, row.observed, row.storageMs].every(Number.isFinite));
    assert.ok(row.storageMs >= row.observed && row.observed >= row.ack);
    if (row.mode === 'touch') {
      assert.deepEqual(row.after.changes, [row.expected]);
      assert.equal(row.after.contacts[0].phase, 0);
      assert.equal(row.after.contacts.at(-1).phase, 3);
    }
  }
  const image = (name: string) =>
    decodePng(readFileSync(join(root, name + '.png'))).rgb;
  const original = image('composer'),
    changed = image('toggle');
  const [x, y, w, h] = toggle.after.box;
  const pixels = (rgb: typeof original) => {
    const crop = [];
    for (let i = Math.ceil(3 * y); i < 3 * (y + h); i++)
      crop.push(
        Buffer.from(
          rgb.subarray((1206 * i + x * 3) * 3, (1206 * i + (x + w) * 3) * 3),
        ),
      );
    return Buffer.concat(crop);
  };
  assert.ok(!pixels(original).equals(pixels(changed)));
  assert.ok(pixels(changed).equals(pixels(image('reopened'))));
  assert.ok(pixels(original).equals(pixels(image('restore'))));
  return {
    leave,
    reenter,
    mode: toggle.mode,
    storageMs: [toggle.storageMs, restore.storageMs],
  };
}
const preference = existsSync(join(root, 'toggle.json'))
  ? verifySwitch()
  : undefined;
if (!preference) assert.deepEqual(push.ids, [...back.ids].reverse());
const pictures = ['settings', 'returned', 'composer'].map((name) =>
  decodePng(readFileSync(join(root, name + '.png'))),
);
for (const image of pictures)
  assert.ok(image.width === 1206 && image.height === 2622);
let max = 0,
  outsideClock = 0,
  changed = 0;
for (let i = 0; i < pictures[0]!.rgb.length; i++) {
  const delta = Math.abs(pictures[0]!.rgb[i]! - pictures[1]!.rgb[i]!);
  max = Math.max(max, delta);
  const x = Math.floor(i / 3) % 1206,
    y = Math.floor(i / (1206 * 3));
  if (x < 114 || x >= 378 || y < 45 || y >= 150)
    outsideClock = Math.max(outsideClock, delta);
  if (pictures[0]!.rgb[i] !== pictures[2]!.rgb[i]) changed++;
}
assert.ok(outsideClock <= 12 && changed > 10000);
const rows = read('edits.jsonl')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line));
assert.equal(rows.length, 20);
function stats(values: number[]) {
  assert.ok(values.every(Number.isFinite));
  values.sort((a, b) => a - b);
  return { median: (values[9]! + values[10]!) / 2, p95: values[18]! };
}
assert.ok(rows.every((r, i) => r.i === i && r.replaced.frames >= 2));
const result = {
  preference,
  push,
  back,
  max,
  outsideClock,
  edits: rows.length,
  roundTrip: stats(rows.map((r) => r.total)),
  nativeAck: stats(rows.map((r) => r.replaced.nativeAck)),
  replyBytes: stats(rows.map((r) => r.replaced.bytes)),
};
writeFileSync(join(root, 'review.json'), JSON.stringify(result, null, 2));
console.log(result);
