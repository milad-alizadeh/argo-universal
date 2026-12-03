import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { feedScenario } from '@repo/mocks/agent/feed-scenarios';
import { assert, expect, it, vi } from 'vitest';
import { openAcpFeedSession } from '#mocks/acp-feed';
import * as linkPreview from '../link-preview';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

type PostedMessage = {
  host: Awaited<ReturnType<typeof openAcpFeedSession>>['host'];
  input: { sessionId: string; id: string };
};

async function post(text: string): Promise<PostedMessage> {
  const { host, sessionId } = await openAcpFeedSession(
    feedScenario([
      { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } },
    ]),
  );

  const page = await host.caller.feed.page({ sessionId, direction: 'tail' });

  const message = page.rows.find(
    (row) => row.sessionUpdate === 'agent_message',
  );

  assert(message);

  return { host, input: { sessionId, id: message.id } };
}

async function imageFixture(
  bytes: Buffer | string,
  name: string,
): Promise<{
  path: string;
  remove: () => Promise<void>;
}> {
  // Outside the Session's Checkout and the system temporary folders.
  const folder = await mkdtemp(join(process.cwd(), '.feed-image-test-'));
  const path = join(folder, name);
  await writeFile(path, bytes);

  return {
    path,
    remove: (): Promise<void> => rm(folder, { recursive: true, force: true }),
  };
}

it('stores an extensionless image posted from outside the Checkout', async () => {
  const { path, remove } = await imageFixture(png, 'A · Screenshot');

  try {
    const { host, input } = await post(`![Screenshot](<${path}>)`);

    const result = await host.caller.media.messageImage({
      ...input,
      href: path,
    });

    assert(result);
    expect(result.blob).toMatchObject({ mime: 'image/png', bytes: png.length });
    expect(await readFile(join(host.blobsFolder, result.blob.blobId))).toEqual(
      png,
    );
  } finally {
    await remove();
  }
});

it.each([
  {
    bytes: png,
    markup: '[Ordinary link]',
    name: 'an image in an ordinary local link',
  },
  {
    bytes: 'Plain text',
    markup: '![Screenshot]',
    name: 'text with an image extension',
  },
])('refuses $name', async ({ bytes, markup }) => {
  const { path, remove } = await imageFixture(bytes, 'Screenshot.png');

  try {
    const { host, input } = await post(`${markup}(<${path}>)`);

    expect(
      await host.caller.media.messageImage({ ...input, href: path }),
    ).toBeNull();
  } finally {
    await remove();
  }
});

it('stores an online image through the public image reader, using its bytes for the MIME type', async () => {
  const href = 'https://images.example.com/chart.png';

  const read = vi.spyOn(linkPreview, 'readPublicImageUrl').mockResolvedValue({
    url: href,
    type: 'application/octet-stream',
    bytes: png,
  });

  try {
    const { host, input } = await post(`[The chart](${href})`);
    const result = await host.caller.media.messageImage({ ...input, href });
    assert(result);
    expect(result.blob).toMatchObject({ mime: 'image/png', bytes: png.length });
    expect(await readFile(join(host.blobsFolder, result.blob.blobId))).toEqual(
      png,
    );
  } finally {
    read.mockRestore();
  }
});
