import { expect, it, onTestFinished } from 'vitest';
import { IdbCompanions } from './idb-companion';

it('fails a start, without crashing, when the companion binary is missing', async () => {
  const previous = process.env['ARGO_IDB_COMPANION'];

  process.env['ARGO_IDB_COMPANION'] = '/nonexistent/idb_companion';
  onTestFinished(() => {
    if (previous === undefined) delete process.env['ARGO_IDB_COMPANION'];
    else process.env['ARGO_IDB_COMPANION'] = previous;
  });

  await expect(new IdbCompanions().connect('TEST-UDID-2623')).rejects.toThrow(
    /ENOENT/u,
  );
});
