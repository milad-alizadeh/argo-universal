import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { feedScenario } from '@repo/mocks/agent/feed-scenarios';
import { makeResolvedTempFolder } from '@repo/mocks/fs/resolved-temp-folder';
import { assert, expect, it, vi } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import {
  previewBytes,
  output,
  stdout,
  input,
  startToolHost,
  readToolRow,
  readToolRowAgain,
  readPreview,
  readBlobText,
} from '#mocks/feed-tool-output';

it('large tool output keeps a 16 KB head and tail, marks the row truncated and stores the full output as Blobs', async () => {
  const host = await startToolHost({
    content: [{ type: 'content', content: { type: 'text', text: output } }],
    rawOutput: { stdout },
  });

  const row = await readToolRow(host);
  const text = readPreview(row);
  expect(text.startsWith('output-head')).toBe(true);
  expect(text.endsWith('output-tail')).toBe(true);
  expect(Buffer.byteLength(text)).toBeLessThanOrEqual(previewBytes + 8);
  expect(typeof row.rawOutput).toBe('string');
  expect(String(row.rawOutput)).toMatch(
    /^\{"stdout":"stdout-head[^]*stdout-tail"\}$/,
  );
  expect(row.rawInput).toEqual({ command: input });
  assert(row._meta);
  const meta = row._meta.argo;
  assert(meta);
  assert(meta.fullOutput);
  assert(meta.fullOutput.content);
  assert(meta.fullOutput.rawOutput);
  expect(meta.truncated).toBe(true);
  expect(meta.fullOutput).toMatchObject({
    content: { mime: 'application/json' },
    rawOutput: { mime: 'application/json' },
  });
  expect(
    JSON.parse(await readBlobText(host, meta.fullOutput.content.blobId)),
  ).toEqual([{ type: 'content', content: { type: 'text', text: output } }]);
  expect(
    JSON.parse(await readBlobText(host, meta.fullOutput.rawOutput.blobId)),
  ).toEqual({ stdout });
});

it('tool output within 16 KB is stored whole without a truncation mark', async () => {
  const host = await startToolHost({
    content: [{ type: 'content', content: { type: 'text', text: 'Done' } }],
    rawOutput: { stdout: 'ok' },
  });

  const row = await readToolRow(host);
  expect(row).toMatchObject({
    content: [{ type: 'content', content: { type: 'text', text: 'Done' } }],
    rawOutput: { stdout: 'ok' },
  });
  const { truncated, fullOutput } = row._meta?.argo ?? {};
  expect(truncated).toBeUndefined();
  expect(fullOutput).toBeUndefined();
});

it('a later update replaces only the output fields it supplies', async () => {
  const host = await startAcpEngine(
    feedScenario([
      {
        sessionUpdate: 'tool_call' as const,
        toolCallId: 'run-1',
        title: 'Run',
        status: 'in_progress' as const,
        content: [
          {
            type: 'content' as const,
            content: { type: 'text' as const, text: output },
          },
        ],
        rawOutput: { stdout },
      },
      {
        sessionUpdate: 'tool_call_update' as const,
        toolCallId: 'run-1',
        status: 'completed' as const,
        content: [
          {
            type: 'content' as const,
            content: { type: 'text' as const, text: 'Done' },
          },
        ],
      },
    ]),
  );

  const row = await readToolRow(host);
  expect(row.content).toEqual([
    { type: 'content', content: { type: 'text', text: 'Done' } },
  ]);
  expect(String(row.rawOutput)).toMatch(/stdout-tail"\}$/);
  assert(row._meta);
  const meta = row._meta.argo;
  assert(meta);
  assert(meta.fullOutput);
  expect(meta.truncated).toBe(true);
  expect(Object.keys(meta.fullOutput)).toEqual(['rawOutput']);
});

it('a capped multibyte text keeps only whole characters', async () => {
  const wide = '€'.repeat(40_000);

  const host = await startToolHost({
    content: [{ type: 'content', content: { type: 'text', text: wide } }],
  });

  const row = await readToolRow(host);
  const text = readPreview(row);
  expect(text).not.toContain('�');
  expect(text.replaceAll('€', '')).toBe('\n…\n');
});

it('an image a tool returns is stored as a Blob the row shows as an image', async () => {
  const png = Buffer.from('a tiny png');
  const blobId = createHash('sha256').update(png).digest('hex');

  const host = await startToolHost({
    kind: 'read',
    content: [
      {
        type: 'content',
        content: {
          type: 'image',
          mimeType: 'image/png',
          data: png.toString('base64'),
        },
      },
    ],
  });

  const row = await readToolRow(host);
  expect(row.content).toEqual([
    {
      type: 'content',
      content: {
        type: 'image',
        mimeType: 'image/png',
        blob: { blobId, mime: 'image/png', bytes: png.length },
      },
    },
  ]);
  expect(await readFile(join(host.blobsFolder, blobId))).toEqual(png);
});

const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

const linkedRead = (path: string): Parameters<typeof startToolHost>[0] => ({
  kind: 'read',
  title: `View Image ${path}`,
  rawInput: { path },
  locations: [{ path }],
  content: [
    {
      type: 'content',
      content: { type: 'resource_link', name: path, uri: path },
    },
  ],
});

it('an image a read only links to is copied into a Blob the row shows as an image', async () => {
  const folder = await makeResolvedTempFolder('linked-image-');
  const path = join(folder, 'frame.png');
  await writeFile(path, tinyPng);
  const blobId = createHash('sha256').update(tinyPng).digest('hex');

  const host = await startToolHost(linkedRead(path));

  const row = await readToolRow(host);
  await vi.waitFor(async () => {
    const shown = await readToolRowAgain(host, row);
    expect(shown.content).toEqual([
      {
        type: 'content',
        content: {
          type: 'image',
          mimeType: 'image/png',
          blob: { blobId, mime: 'image/png', bytes: tinyPng.length },
        },
      },
    ]);
  });
  expect(await readFile(join(host.blobsFolder, blobId))).toEqual(tinyPng);
});
