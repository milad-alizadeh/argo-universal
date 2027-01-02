import { afterEach, expect, it, vi } from 'vitest';
import { openTestDatabase } from '#mocks/database';
import type { WriterJob } from '../storage';
import { ScheduleStore } from './schedule-store';

const sessionId = 'session-1';

const id = 'watch';

const now = 1_800_000_000_000;

afterEach(() => {
  vi.useRealTimers();
});

it.each([
  { edit: { intervalSeconds: 900 }, nextAt: now + 900_000 },
  { edit: { onceAt: now + 60_000 }, nextAt: now + 60_000 },
])(
  'keeps the occurrence an edit set while the last one was being sent: $edit',
  async ({ edit, nextAt }) => {
    vi.useFakeTimers({ toFake: ['Date'], now });
    const { database, remove } = openTestDatabase();

    const write = async (job: WriterJob): Promise<void> => {
      database.transaction((tx) => job.commit(tx));
    };

    const store = new ScheduleStore({
      database,
      createId: (): string => id,
      open: { write },
    });

    try {
      await store.insert({
        id,
        sessionId,
        prompt: [{ type: 'text', text: 'Check the build' }],
        cadence: { type: 'interval', intervalSeconds: 300 },
        anchorAt: now - 300_000,
        nextAt: now,
        endsAt: null,
        paused: false,
        task: null,
      });

      const due = store.occurrence(id);
      expect.assert(due !== undefined);
      await store.change({ sessionId, id, action: 'edit', ...edit });
      await write(due.deliveryWrite);

      expect(store.list(sessionId)).toMatchObject([
        { id, nextAt, lastQueuedAt: now, state: 'active' },
      ]);
    } finally {
      remove();
    }
  },
);
