import { readdir } from 'node:fs/promises';
import { expect, it, onTestFinished } from 'vitest';
import { socketBase, udidHash } from './companion-socket';
import { IdbCompanions } from './idb-companion';

it('fails a start, without crashing, when the companion binary is missing', async () => {
  const previous = process.env['ARGO_IDB_COMPANION'];

  process.env['ARGO_IDB_COMPANION'] = '/nonexistent/idb_companion';
  onTestFinished(() => {
    if (previous === undefined) delete process.env['ARGO_IDB_COMPANION'];
    else process.env['ARGO_IDB_COMPANION'] = previous;
  });

  const udid = `TEST-UDID-${Date.now()}`;

  await expect(new IdbCompanions().connect(udid)).rejects.toThrow(/ENOENT/u);

  // The start's socket folder does not outlive the failed start.
  const left = (await readdir(socketBase())).filter((name) =>
    name.includes(udidHash(udid)),
  );

  expect(left).toEqual([]);
});
