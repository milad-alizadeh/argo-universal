import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Control, Pair } from '../protocol.mts';

type State = {
  box: Control['box'];
  on: boolean;
  enabled: boolean;
  changes: boolean[];
  contacts?: { phase: number }[];
};
type Order = (
  data: Record<string, unknown>,
) => Promise<Record<string, unknown>>;
export async function switchCase(
  home: string,
  mode: string,
  ask: Order,
  tap: (p: Pair) => Promise<void>,
  find: (name: string) => Promise<Control>,
  still: (name: string) => Promise<void>,
  revisit: () => Promise<void>,
) {
  assert.ok(mode === 'touch' || mode === 'accessibility');
  const name = 'Follow-up suggestions';
  const state = async (action: string) =>
    (await ask({ editor: { switch: action } })) as State;
  const original = (await state('inspect')).on;
  const path = join(
    home,
    'Library/Application Support/app.argo.dev/RCTAsyncLocalStorage_V1/manifest.json',
  );
  function saved() {
    try {
      return (
        JSON.parse(readFileSync(path, 'utf8'))['follow-up-suggestions'] ?? null
      );
    } catch (error) {
      if (error instanceof SyntaxError) return null;
      throw error;
    }
  }
  const initial = saved();
  assert.equal(original, initial !== 'false');
  async function check(value: boolean) {
    const control = await find(name);
    assert.equal(control.value, value ? '1' : '0');
    assert.equal((await state('inspect')).on, value);
    assert.equal(saved(), String(value));
  }
  async function change(stage: string, expected: boolean) {
    const before = await state('begin');
    assert.equal(before.on, !expected);
    assert.equal(before.enabled, true);
    const [x, y, w, h] = before.box;
    const start = performance.now();
    if (mode === 'touch') await tap([x + w / 2, y + h / 2]);
    else assert.equal((await ask({ activate: name })).ok, true);
    const ack = performance.now();
    let observed: number | undefined;
    for (;;) {
      const current = await state('inspect');
      if (
        current.on === expected &&
        (await find(name)).value === (expected ? '1' : '0')
      ) {
        observed ??= performance.now();
        if (saved() === String(expected)) break;
      }
      if (performance.now() - start > 3000) break;
      await new Promise<void>((done) =>
        setTimeout(
          done,
          Math.min(40, Math.max(1, (performance.now() - ack) / 5)),
        ),
      );
    }
    const end = performance.now();
    const after = await state('end');
    const row = {
      mode,
      initial: before.on,
      expected,
      ack: ack - start,
      observed: observed === undefined ? null : observed - start,
      storageMs: saved() === String(expected) ? end - start : null,
      after,
    };
    writeFileSync(join(home, stage + '.json'), JSON.stringify(row, null, 2));
    console.log(
      stage,
      mode,
      row.ack,
      row.observed,
      row.storageMs,
      after.changes,
    );
    assert.ok(observed, stage + ' failed');
    if (mode === 'touch') {
      assert.deepEqual(after.changes, [expected]);
      assert.equal(after.contacts?.[0]?.phase, 0);
      assert.equal(after.contacts?.at(-1)?.phase, 3);
    }
    await check(expected);
    await still(stage);
  }
  try {
    await change('toggle', !original);
    await revisit();
    await check(!original);
    await still('reopened');
  } finally {
    if ((await state('inspect')).on !== original)
      await change('restore', original);
  }
  await check(original);
}
