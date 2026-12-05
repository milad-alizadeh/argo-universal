import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { FileServerIndex } from './pool-servers';

// A process id no process has: the kernel's limit is far below it.
const deadPid = 2_000_000_000;

const indexFolder = (): Promise<string> =>
  mkdtemp(join(tmpdir(), 'pool-index-'));

async function withRegistry(udids: string[]): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'pool-servers-'));
  const registry = join(folder, 'pool.json');

  await writeFile(
    registry,
    JSON.stringify({
      devices: udids.map((udid) => ({ udid, name: udid })),
      leases: [],
    }),
  );

  return registry;
}

it("hands the devices in a dead Server's registry to the caller, once, and forgets that Server", async () => {
  const folder = await indexFolder();
  const dead = await withRegistry(['A', 'B']);
  const live = await withRegistry(['C']);

  await mkdir(folder, { recursive: true });
  await writeFile(
    join(folder, 'dead.json'),
    JSON.stringify({ pid: deadPid, registry: dead }),
  );
  await new FileServerIndex(folder, live).register();

  const handled: string[][] = [];
  const index = new FileServerIndex(folder, live);

  await index.reap(async (udids) => void handled.push(udids));
  await index.reap(async (udids) => void handled.push(udids));

  expect(handled).toEqual([['A', 'B']]);
  expect((await readdir(folder)).sort()).toEqual([`${process.pid}.json`]);
});

it('keeps a dead Server listed when its devices could not be handled', async () => {
  const folder = await indexFolder();
  const dead = await withRegistry(['A']);

  await writeFile(
    join(folder, 'dead.json'),
    JSON.stringify({ pid: deadPid, registry: dead }),
  );

  await new FileServerIndex(folder, dead).reap(async () => {
    throw new Error('simctl failed');
  });

  expect(await readdir(folder)).toEqual(['dead.json']);
});

it('reaps the Servers after one whose entry or registry is damaged, and drops the damaged entry', async () => {
  const folder = await indexFolder();
  const good = await withRegistry(['A']);

  await writeFile(join(folder, '1-damaged.json'), '{not json');
  await writeFile(
    join(folder, '2-damaged-registry.json'),
    JSON.stringify({
      pid: deadPid,
      registry: join(folder, 'missing-dir', 'x'),
    }),
  );
  await writeFile(
    join(folder, '3-good.json'),
    JSON.stringify({ pid: deadPid, registry: good }),
  );

  const handled: string[][] = [];

  await new FileServerIndex(folder, good).reap(
    async (udids) => void handled.push(udids),
  );

  expect(handled).toEqual([[], ['A']]);
  expect(await readdir(folder)).toEqual([]);
});
