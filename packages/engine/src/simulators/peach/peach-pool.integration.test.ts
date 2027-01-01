import { expect, it, onTestFinished, vi } from 'vitest';
import { FakePeach } from '#mocks/fake-peach';
import type { RunCheckout } from '../../runs';
import type { LeaseUse } from '../simulator-ports';
import { PeachPool } from './peach-pool';

const minute = 60_000;

const at = (checkoutPath: string): RunCheckout => ({
  projectId: 'project',
  checkoutPath,
});

interface Lent {
  peach: FakePeach;
  pool: PeachPool;
  // The Checkouts whose leases the pool ended.
  ended: string[];
  // Checkouts in use now, and ones with no open Session.
  busy: Set<string>;
  closed: Set<string>;
}

// A pool that has lent and started a device for each Checkout, a minute apart.
async function lent(...paths: string[]): Promise<Lent> {
  vi.useFakeTimers({ toFake: ['Date'] });
  onTestFinished(() => void vi.useRealTimers());

  const peach = new FakePeach();
  const pool = new PeachPool(peach.cli);
  const busy = new Set<string>();
  const closed = new Set<string>();
  const ended: string[] = [];

  const use: LeaseUse = {
    busy: ({ checkoutPath }) => busy.has(checkoutPath),
    inSession: ({ checkoutPath }) => !closed.has(checkoutPath),
    ended: ({ checkoutPath }) => void ended.push(checkoutPath),
  };

  pool.observe(use);

  for (const path of paths) {
    await pool.host.boot(await pool.lease(at(path)));
    vi.setSystemTime(Date.now() + minute);
  }

  return { peach, pool, ended, busy, closed };
}

it('ends a lease left idle or without an open Session, and keeps hold of the rest', async () => {
  const { peach, pool, ended, busy, closed } = await lent('/a', '/b', '/c');

  closed.add('/a');
  await pool.sweep();
  expect(ended).toEqual(['/a']);

  busy.add('/c');
  vi.setSystemTime(Date.now() + 180 * minute);
  await pool.sweep();

  expect(ended).toEqual(['/a', '/b']);
  expect(peach.running).toEqual(new Set(['sim-3']));
  expect(peach.calls.at(-1)).toBe('claim sim-3');
});

it('takes back a lease no open Session uses before one left alone for longer', async () => {
  const { pool, ended, closed } = await lent('/a', '/b', '/c');

  vi.setSystemTime(Date.now() + 30 * minute);
  closed.add('/c');
  await pool.lease(at('/d'));

  expect(ended).toEqual(['/c']);
});

it('gives up a start when its lease ends or the Server closes', async () => {
  const { peach, pool } = await lent();
  const release = peach.hold('open');
  const booting = pool.host.boot(await pool.lease(at('/a')));

  booting.catch(() => {});
  await expect.poll(() => peach.calls).toEqual(['open sim-1']);
  await pool.release(at('/a'));

  expect(peach.calls).toEqual(['open sim-1', 'give up sim-1']);
  release();
  await expect(booting).rejects.toThrow('no longer leases');
  expect(peach.running.size).toBe(0);
});

it('lends nothing once the Server closes', async () => {
  const { peach, pool } = await lent('/a');

  await pool.close();

  await expect(pool.lease(at('/b'))).rejects.toThrow('closing');
  expect(peach.running.size).toBe(0);
});
