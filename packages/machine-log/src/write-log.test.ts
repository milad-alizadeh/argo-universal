import { join } from 'node:path';
import { expect, it, vi, type Mock } from 'vitest';
import { writeLog } from './write-log';

const entry = {
  home: '/server-home',
  label: 'engine',
  line: 'databaseWriter: could not write, keeping 2 jobs to retry',
};

const diskFull = Object.assign(new Error('no space left on device'), {
  code: 'ENOSPC',
});

type TestLogFiles = {
  appendFileSync: Mock<() => void>;
  mkdirSync: Mock<() => undefined>;
};

const createLogFiles = (): TestLogFiles => ({
  appendFileSync: vi.fn<() => void>(),
  mkdirSync: vi.fn<() => undefined>(),
});

it.each(['mkdirSync', 'appendFileSync'] as const)(
  'keeps the diagnostic on stdout when %s runs out of space',
  (fileOperation) => {
    using stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    const files = createLogFiles();

    files[fileOperation].mockImplementationOnce(() => {
      throw diskFull;
    });

    writeLog(entry, files);

    expect(stdout.mock.calls[0]?.[0]).toContain(entry.line);
  },
);

it('resumes file logging after a disk-full error', () => {
  using stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  const files = createLogFiles();

  files.appendFileSync.mockImplementationOnce(() => {
    throw diskFull;
  });

  writeLog(entry, files);

  writeLog(entry, files);

  expect(files.appendFileSync).toHaveBeenLastCalledWith(
    join(entry.home, 'logs', 'engine.log'),
    stdout.mock.calls[1]?.[0],
  );
});

it('surfaces other log file errors', () => {
  using _stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  const files = createLogFiles();

  const denied = Object.assign(new Error('permission denied'), {
    code: 'EACCES',
  });

  files.appendFileSync.mockImplementationOnce(() => {
    throw denied;
  });

  expect(() => writeLog(entry, files)).toThrow(denied);
});
