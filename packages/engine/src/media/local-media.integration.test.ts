import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { project, session } from '@repo/db/schema';
import { makeResolvedTempFolder } from '@repo/mocks/fs/resolved-temp-folder';
import { beforeEach, describe, expect, it } from 'vitest';
import { startEngineTestHost } from '#mocks/engine';
import {
  copyLocalMedia,
  type LocalMediaDeps,
  readLocalImage,
} from './local-media';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

const sessionId = 'media-session';

const secretName = 'secret.png';

const routerSession = 'router-session';

let checkout: string;

let temporary: string;

let outside: string;

let deps: LocalMediaDeps;

let blobsFolder: string;

// Three folders that are not one inside another: the Checkout, the temporary folder the test names, and a folder that is neither.
beforeEach(async (): Promise<void> => {
  checkout = await makeResolvedTempFolder('media-checkout-');
  temporary = await makeResolvedTempFolder('media-temporary-');
  outside = await makeResolvedTempFolder('media-outside-');
  const host = await startEngineTestHost();

  blobsFolder = host.blobsFolder;
  host.database
    .insert(project)
    .values({ id: 'media-project', path: checkout, name: 'media' })
    .run();
  host.database
    .insert(session)
    .values({
      id: sessionId,
      projectId: 'media-project',
      agent: 'mock',
      checkoutPath: checkout,
      projectionVersion: 1,
    })
    .run();
  deps = {
    database: host.database,
    databaseWriter: host.databaseWriter,
    blobsFolder,
    temporaryFolders: [temporary],
  };
});

const copy = (
  path: string,
  id = sessionId,
): ReturnType<typeof copyLocalMedia> =>
  copyLocalMedia(deps, { sessionId: id, path });

const write = async (
  folder: string,
  name: string,
  bytes: Buffer,
): Promise<string> => {
  const path = join(folder, name);
  await writeFile(path, bytes);

  return path;
};

describe('a file the Agent named', (): void => {
  it('inside the Checkout becomes a Blob of its bytes', async (): Promise<void> => {
    const stored = await copy(await write(checkout, 'shot.png', png));

    expect(stored).toMatchObject({ mime: 'image/png', bytes: png.length });
    expect(await readFile(join(blobsFolder, stored?.blobId ?? ''))).toEqual(
      png,
    );
  });

  it('inside a temporary folder becomes a Blob', async (): Promise<void> => {
    const stored = await copy(
      await write(temporary, 'demo.mp4', Buffer.from('video')),
    );

    expect(stored).toMatchObject({ mime: 'video/mp4', bytes: 5 });
  });

  it('is stored once however often it is copied', async (): Promise<void> => {
    const path = await write(checkout, 'shot.png', png);
    const first = await copy(path);
    const second = await copy(path);

    expect(second).toEqual(first);
    expect(readdirSync(blobsFolder)).toEqual([first?.blobId]);
  });

  it('may be named by a file URI', async (): Promise<void> => {
    const path = await write(checkout, 'my shot.png', png);

    expect(await copy(pathToFileURL(path).href)).toMatchObject({
      mime: 'image/png',
    });
  });

  it('is a video by its name and an image by its bytes', async (): Promise<void> => {
    const notAnImage = await write(checkout, 'fake.png', Buffer.from('text'));

    expect(await copy(notAnImage)).toBeNull();
    expect(
      await copy(await write(checkout, 'clip.MOV', Buffer.from('mov'))),
    ).toMatchObject({
      mime: 'video/quicktime',
    });
  });
});

describe('a file the Agent may not have copied', (): void => {
  it('outside the Checkout and the temporary folders', async (): Promise<void> => {
    expect(await copy(await write(outside, secretName, png))).toBeNull();
  });

  it('reached by a link inside a temporary folder that leaves it', async (): Promise<void> => {
    const target = await write(outside, secretName, png);
    const link = join(temporary, 'innocent.png');
    await symlink(target, link);

    expect(await copy(link)).toBeNull();
  });

  it('reached by a link to a folder that leaves the Checkout', async (): Promise<void> => {
    await symlink(outside, join(checkout, 'folder'));
    await write(outside, secretName, png);

    expect(await copy(join(checkout, 'folder', secretName))).toBeNull();
  });

  it('reached through `..`', async (): Promise<void> => {
    await write(outside, secretName, png);
    const traversal = `${checkout}/../${outside.split('/').pop()}/secret.png`;

    expect(await copy(traversal)).toBeNull();
  });

  it('a link inside the Checkout that stays inside is read', async (): Promise<void> => {
    const target = await write(checkout, 'real.png', png);
    await mkdir(join(checkout, 'nested'));
    await symlink(target, join(checkout, 'nested', 'alias.png'));

    expect(await copy(join(checkout, 'nested', 'alias.png'))).not.toBeNull();
  });

  it.each([
    ['a text file', 'notes.txt'],
    ['a script', 'run.sh'],
    ['a file with no extension', 'README'],
  ])('that is %s', async (_name, file): Promise<void> => {
    expect(
      await copy(await write(checkout, file, Buffer.from('text'))),
    ).toBeNull();
  });

  it.each([
    ['a relative path', 'shot.png'],
    ['a home path', '~/shot.png'],
    ['an https URL', 'https://example.com/shot.png'],
    ['a data URI', 'data:image/png;base64,AAAA'],
    ['a malformed file URI', 'file://host/etc/shot.png'],
  ])('named by %s', async (_name, path): Promise<void> => {
    await write(checkout, 'shot.png', png);

    expect(await copy(path)).toBeNull();
  });

  it('of a Session the Server does not know', async (): Promise<void> => {
    expect(
      await copy(await write(checkout, 'shot.png', png), 'unknown'),
    ).toBeNull();
  });

  it('that is missing, or is a folder', async (): Promise<void> => {
    expect(await copy(join(checkout, 'gone.png'))).toBeNull();
    await mkdir(join(checkout, 'folder.png'));
    expect(await copy(join(checkout, 'folder.png'))).toBeNull();
  });

  it('that is over the limit, leaving nothing stored', async (): Promise<void> => {
    deps = { ...deps, limitBytes: (): number => 10 };

    expect(
      await copy(await write(checkout, 'big.mp4', Buffer.alloc(11))),
    ).toBeNull();
    expect(existsSync(blobsFolder) ? readdirSync(blobsFolder) : []).toEqual([]);
  });
});

it('answers through media.local with a Blob for the Session', async (): Promise<void> => {
  const host = await startEngineTestHost();
  const folder = await makeResolvedTempFolder('media-router-');
  await writeFile(join(folder, 'shot.png'), png);

  host.database
    .insert(project)
    .values({ id: 'router-project', path: folder, name: 'router' })
    .run();
  host.database
    .insert(session)
    .values({
      id: routerSession,
      projectId: 'router-project',
      agent: 'mock',
      checkoutPath: folder,
      projectionVersion: 1,
    })
    .run();

  expect(
    await host.caller.media.local({
      sessionId: routerSession,
      path: join(folder, 'shot.png'),
    }),
  ).toEqual({ blob: expect.objectContaining({ mime: 'image/png' }) });
  expect(
    await host.caller.media.local({
      sessionId: routerSession,
      path: '/etc/hosts',
    }),
  ).toBeNull();
});

const read = (path: string): ReturnType<typeof readLocalImage> =>
  readLocalImage(deps, { sessionId, path });

describe('an image a read links to', (): void => {
  it('is read whole, named by its bytes', async (): Promise<void> => {
    const stored = await read(await write(temporary, 'frame.png', png));

    expect(stored?.blob).toMatchObject({
      mime: 'image/png',
      bytes: png.length,
    });
    expect(stored?.data).toEqual(png);
  });

  it('is nothing when it is not an image, missing, too large or outside', async (): Promise<void> => {
    const small = { ...deps, limitBytes: (): number => png.length - 1 };

    expect(
      await read(await write(checkout, 'fake.png', Buffer.from('text'))),
    ).toBeNull();
    expect(await read(join(checkout, 'gone.png'))).toBeNull();
    expect(await read(await write(checkout, 'clip.mp4', png))).toBeNull();
    expect(await read(await write(outside, secretName, png))).toBeNull();
    expect(
      await readLocalImage(small, {
        sessionId,
        path: await write(checkout, 'big.png', png),
      }),
    ).toBeNull();
  });
});
