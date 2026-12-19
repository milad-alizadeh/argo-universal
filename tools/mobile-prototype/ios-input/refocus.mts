import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Pair } from '../protocol.mts';

type Contact = { phase: number; point: Pair; target: { kind: string }[] };
type Hit = { inside: boolean; point: Pair; hit: string };
export async function refocus(
  home: string,
  send: (data: Record<string, unknown>) => Promise<Record<string, unknown>>,
  tap: (point: Pair) => Promise<void>,
  capture: (name: string) => Promise<void>,
  checkDigit: (text: string) => Promise<void>,
  key: (id: string) => Promise<void>,
) {
  const inspect = async () =>
    (await send({ editor: { expected: '127.0.0.1' } })).fields as {
      keyboard: number;
      focused: boolean;
      matches: boolean;
    }[];
  const command = (contact: string) =>
    send({ editor: { keyboard: 4, contact } });
  const before = await inspect();
  assert.ok(before.some((f) => f.keyboard === 3 && f.focused && f.matches));
  let touched = false;
  for (const index of [12, 5]) {
    const report = await command('begin');
    const samples = report.samples as Hit[];
    assert.equal(samples.length, 15);
    const chosen = samples.find((s) => s.inside) ?? samples[index]!;
    await tap(chosen.point);
    const after = await command('end');
    const contacts = after.contacts as Contact[];
    const trace = { ...report, chosen, ...after };
    writeFileSync(
      join(home, 'refocus-' + index + '.json'),
      JSON.stringify(trace, null, 2),
    );
    console.log(
      'hit-test',
      chosen,
      'delivery',
      contacts.map((t) => [t.phase, t.target[0]?.kind]),
      'focus',
      after.focused,
    );
    assert.ok(
      contacts.some((c) => c.phase === 0) &&
        contacts.some((c) => c.phase === 3),
    );
    await capture('after-tap-' + index);
    touched = (await inspect()).some((f) => f.keyboard === 4 && f.focused);
    if (touched) break;
  }
  const started = performance.now();
  if (!touched) assert.equal((await command('focus')).accepted, true);
  const acknowledged = performance.now();
  await key('2');
  await checkDigit('2');
  const typed = performance.now();
  const current = await inspect();
  assert.ok(current.some((f) => f.keyboard === 4 && f.focused));
  assert.ok(current.some((f) => f.keyboard === 3 && !f.focused && f.matches));
  await capture('refocused');
  await key('Delete');
  await checkDigit('');
  const result = {
    touchFocused: touched,
    programmatic: !touched,
    ackMs: acknowledged - started,
    focusThroughDigitMs: typed - started,
    retained: true,
  };
  writeFileSync(
    join(home, 'focus-result.json'),
    JSON.stringify(result, null, 2),
  );
  console.log(result);
}
