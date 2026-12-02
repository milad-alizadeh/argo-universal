import { execFileSync } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { project, session } from '@repo/db/schema';
import { resolveExecutable } from '@repo/executables';
import { makeResolvedTempFolder } from '@repo/mocks/fs/resolved-temp-folder';
import { beforeEach, describe, expect, it } from 'vitest';
import { startEngineTestHost } from '#mocks/engine';
import { type DiffImagesDeps, readDiffImages } from './diff-images';

const onePixel = (hex: string): Buffer =>
  Buffer.from(
    `89504e470d0a1a0a0000000d494844520000000100000001080600000${hex}`,
    'hex',
  );

const oldPng = onePixel('01f15c489');

const newPng = onePixel('02a7d3c11');

const svg = (fill: string): Buffer =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg"><rect fill="${fill}"/></svg>`,
  );

const sessionId = 'diff-images-session';

let checkout: string;

let deps: DiffImagesDeps;

let blobsFolder: string;

const git = (...args: string[]): void => {
  execFileSync(resolveExecutable('git'), ['-C', checkout, ...args], {
    stdio: 'ignore',
  });
};

const commitFile = async (name: string, bytes: Buffer): Promise<void> => {
  await writeFile(join(checkout, name), bytes);
  git('add', name);
  git('commit', '-q', '-m', `add ${name}`);
};

beforeEach(async (): Promise<void> => {
  checkout = await makeResolvedTempFolder('diff-images-');
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  await commitFile('README.md', Buffer.from('readme\n'));
  const host = await startEngineTestHost();

  blobsFolder = host.blobsFolder;
  host.database
    .insert(project)
    .values({ id: 'diff-images-project', path: checkout, name: 'images' })
    .run();
  host.database
    .insert(session)
    .values({
      id: sessionId,
      projectId: 'diff-images-project',
      agent: 'mock',
      checkoutPath: checkout,
      projectionVersion: 1,
    })
    .run();
  deps = {
    database: host.database,
    databaseWriter: host.databaseWriter,
    blobsFolder,
    temporaryFolders: [],
  };
});

const read = (path: string): ReturnType<typeof readDiffImages> =>
  readDiffImages(deps, {
    sessionId,
    selection: {
      checkout,
      projectCheckout: checkout,
      comparison: 'uncommitted',
      path,
    },
  });

const stored = (blobId: string | undefined): Promise<Buffer> =>
  readFile(join(blobsFolder, blobId ?? 'missing'));

describe('the images of a changed file', (): void => {
  it('are the committed bytes and the Checkout bytes of a modified image', async (): Promise<void> => {
    await commitFile('logo.png', oldPng);
    await writeFile(join(checkout, 'logo.png'), newPng);

    const images = await read('logo.png');

    expect(images.old).toMatchObject({
      mime: 'image/png',
      bytes: oldPng.length,
    });
    expect(images.new).toMatchObject({
      mime: 'image/png',
      bytes: newPng.length,
    });
    expect(await stored(images.old?.blobId)).toEqual(oldPng);
    expect(await stored(images.new?.blobId)).toEqual(newPng);
  });

  it('have no old side for a new image', async (): Promise<void> => {
    await writeFile(join(checkout, 'new.png'), newPng);

    const images = await read('new.png');

    expect(images.old).toBeNull();
    expect(await stored(images.new?.blobId)).toEqual(newPng);
  });

  it('have no new side for a deleted image', async (): Promise<void> => {
    await commitFile('gone.png', oldPng);
    await rm(join(checkout, 'gone.png'));

    const images = await read('gone.png');

    expect(await stored(images.old?.blobId)).toEqual(oldPng);
    expect(images.new).toBeNull();
  });

  it('read an SVG as an image on both sides', async (): Promise<void> => {
    await commitFile('icon.svg', svg('red'));
    await writeFile(join(checkout, 'icon.svg'), svg('blue'));

    const images = await read('icon.svg');

    expect(images.old?.mime).toBe('image/svg+xml');
    expect(images.new?.mime).toBe('image/svg+xml');
    expect(await stored(images.new?.blobId)).toEqual(svg('blue'));
  });

  it('leave out a side heavier than an image may weigh', async (): Promise<void> => {
    await commitFile('logo.png', oldPng);
    await writeFile(join(checkout, 'logo.png'), newPng);
    deps = { ...deps, limitBytes: (): number => oldPng.length - 1 };

    expect(await read('logo.png')).toEqual({ old: null, new: null });
  });

  it('leave out bytes that are not an image, whatever the name says', async (): Promise<void> => {
    await commitFile('fake.png', Buffer.from('not an image'));
    await writeFile(join(checkout, 'fake.png'), Buffer.from('still not one'));

    expect(await read('fake.png')).toEqual({ old: null, new: null });
  });

  it('are none for a path that is not a changed file', async (): Promise<void> => {
    await commitFile('logo.png', oldPng);

    expect(await read('logo.png')).toEqual({ old: null, new: null });
    expect(await read('../outside.png')).toEqual({ old: null, new: null });
  });
});
