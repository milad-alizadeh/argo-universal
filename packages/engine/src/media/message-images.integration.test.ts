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

const imageNames = [
  {
    name: 'an extensionless Markdown image',
    file: 'A · Screenshot',
    text: (path: string): string => `![Screenshot](<${path}>)`,
  },
  {
    name: 'an ordinary link',
    file: 'Other · 2.png',
    text: (path: string): string => `[The shot](<${path}>)`,
  },
  {
    name: 'an inline code path',
    file: 'inline.png',
    text: (path: string): string => `File: \`${path}\``,
  },
];

it.each(imageNames)(
  'stores $name from outside the Checkout',
  async ({ file, text }) => {
    const { path, remove } = await imageFixture(png, file);

    try {
      const { host, input } = await post(text(path));

      const result = await host.caller.media.messageImage({
        ...input,
        href: path,
      });

      assert(result);
      expect(result.blob).toMatchObject({
        mime: 'image/png',
        bytes: png.length,
      });
      expect(
        await readFile(join(host.blobsFolder, result.blob.blobId)),
      ).toEqual(png);
    } finally {
      await remove();
    }
  },
);

it('refuses a readable image the Agent did not name', async () => {
  const { path, remove } = await imageFixture(png, 'Unposted.png');

  try {
    const { host, input } = await post('No image was named.');

    expect(
      await host.caller.media.messageImage({ ...input, href: path }),
    ).toBeNull();
  } finally {
    await remove();
  }
});

it.each(imageNames)(
  'refuses non-image bytes named as $name',
  async ({ file, text }) => {
    const { path, remove } = await imageFixture('Plain text', file);

    try {
      const { host, input } = await post(text(path));

      expect(
        await host.caller.media.messageImage({ ...input, href: path }),
      ).toBeNull();
    } finally {
      await remove();
    }
  },
);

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
