import AsyncStorage from '@react-native-async-storage/async-storage';
import { describe, expect, it, vi } from 'vitest';
import { memoryStorage } from '../../../../mocks/memory-storage';
import { keptViewedOnDevice } from './kept-viewed';

const session = 'session-1';
const main = { kind: 'main' } as const;

const marks = { '/repo/a.ts': 'modify:::2:1' };

function stubMemoryStorage(): ReturnType<typeof memoryStorage> {
  const storage = memoryStorage();
  vi.stubGlobal('window', { localStorage: storage });

  return storage;
}

describe('Viewed marks kept on this Device', () => {
  it('keeps a Session comparison\'s marks past a restart of the App', async () => {
    stubMemoryStorage();
    const before = keptViewedOnDevice();
    before.keep(session, main, marks);
    // The App's run ends once its writes have saved; a new run reads them.
    await before.load(session, main);

    expect(await keptViewedOnDevice().load(session, main)).toEqual(marks);
  });

  it('keeps each Session and each comparison apart', async () => {
    stubMemoryStorage();
    const kept = keptViewedOnDevice();
    kept.keep(session, main, marks);

    expect(await kept.load('session-2', main)).toEqual({});
    expect(
      await kept.load(session, { kind: 'branch', branch: 'release' }),
    ).toEqual({});
  });

  it('forgets a Session whose last mark is cleared', async () => {
    const storage = stubMemoryStorage();
    const kept = keptViewedOnDevice();
    kept.keep(session, main, marks);
    kept.keep(session, main, {});

    expect(await kept.load(session, main)).toEqual({});
    expect(storage.getItem('changes-viewed:main:session-1')).toBeNull();
  });

  it('reads no marks when the kept text is not marks', async () => {
    const storage = stubMemoryStorage();
    storage.setItem('changes-viewed:main:session-1', '{"nope":true}');

    expect(await keptViewedOnDevice().load(session, main)).toEqual({});
  });

  it('reads no marks when the read fails', async () => {
    stubMemoryStorage();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(AsyncStorage, 'getItem').mockRejectedValue(
      new Error('Storage is unavailable'),
    );

    expect(await keptViewedOnDevice().load(session, main)).toEqual({});
  });
});
