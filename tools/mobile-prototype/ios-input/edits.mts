import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';

type Field = {
  focused: boolean;
  matches: boolean;
  keyboard: number;
  length: number;
  selection: number[];
};
type Request = Record<string, unknown>;
type Response = {
  frames?: number;
  acceptedMs?: number;
  editor?: Field;
  fields?: Field[];
  error?: string;
};
export async function exercise(
  send: (request: Request) => Promise<Response>,
  home: string,
) {
  const ip = '127.0.0.1';
  const query = async (editor: Request) => send({ editor });
  const inspect = async (expected: string) => {
    const reply = await query({ expected });
    const visible = reply.fields?.filter((f) => f.focused) ?? [];
    assert.equal(visible.length, 1);
    const field = visible[0]!;
    assert.equal(field.keyboard, 3);
    assert.ok(field.matches);
    return field;
  };
  let before = ip;
  let { selection: caret } = await inspect(ip);
  const negatives: [Request, string][] = [
    [{ keyboard: 4 }, 'target not uniquely focused'],
    [{ before: '127' }, 'stale editor'],
    [{ caret: [0, 0] }, 'stale editor'],
    [{ span: [0, 10] }, 'invalid UTF-16 range'],
  ];
  for (const [overrides, error] of negatives) {
    assert.equal(
      (
        await query({
          action: 'select',
          keyboard: 3,
          before,
          caret,
          span: [0, 1],
          ...overrides,
        })
      ).error,
      error,
    );
    assert.deepEqual((await inspect(ip)).selection, caret);
  }
  const edit = async (
    action: string,
    expected: string,
    selection: number[],
    props: Request = {},
  ) => {
    const request = { action, keyboard: 3, before, caret, expected, ...props };
    const result = await query(request);
    assert.ok(result.editor?.matches, result.error ?? 'edit refused');
    assert.deepEqual(result.editor.selection, selection);
    before = expected;
    caret = selection;
    return {
      bytes: Buffer.byteLength(JSON.stringify(result)) + 1,
      frames: result.frames,
      nativeAck: result.acceptedMs,
    };
  };
  await edit('insert', ip + ':0', [11, 11], { text: ':0' });
  await edit('delete', ip + ':', [10, 10]);
  await edit('delete', ip, [9, 9]);

  for (let i = 0; i < 20; i++) {
    const start = performance.now();
    assert.deepEqual((await inspect(before)).selection, caret);

    const insert = performance.now();
    const text = i % 2 === 0 ? '2' : '1';
    const replaced = await edit('replace', ip.slice(0, 8) + text, [9, 9], {
      span: [8, 9],
      text,
    });
    const ack = performance.now();
    assert.deepEqual((await inspect(before)).selection, [9, 9]);
    const end = performance.now();
    const row = {
      i,
      total: end - start,
      replace: ack - insert,
      replaceAndRead: end - insert,
      replaced,
    };

    appendFileSync(join(home, 'edits.jsonl'), JSON.stringify(row) + '\n');
  }
  assert.equal(before, ip);
  console.log('PASS 20 replacements, deletion, stale and unfocused rejection');
}
