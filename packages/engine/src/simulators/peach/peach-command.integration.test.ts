import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import { writeFakeBrowser } from '#mocks/fake-browser';
import { PeachCommand } from './peach-command';

// Never aborts: the simulator is wanted until the test ends.
const wanted = new AbortController().signal;

interface FakeCli {
  command: PeachCommand;
  // Each call's identity, streaming setting and arguments.
  calls: () => Promise<string[]>;
  // The arguments each browser was started with.
  browsers: () => Promise<string[]>;
}

const link = (name: string): string =>
  `http://0a.runtime.localhost:7668/?device=iphone-16&inspectOpen=cli-${name}`;

const listed = JSON.stringify([
  { id: 'gone', readyState: 'closed', url: link('mine') },
  { id: 'theirs', readyState: 'open', url: link('theirs') },
  {
    id: 'mine',
    readyState: 'open',
    url: `${link('mine')}&orientation=portrait`,
  },
]);

const lines = (file: string): Promise<string[]> =>
  vi.waitFor(async () => (await readFile(file, 'utf8')).trim().split('\n'));

/*
 * A stand-in for Peach's CLI: `open` prints its link among other lines, and `list` answers with a closed simulator of the same
 * name and someone else's beside the open one, as the real CLI does for a while after a close.
 */
async function fakeCli(opening = `echo '  ${link('mine')}'`): Promise<FakeCli> {
  const home = await mkdtemp(join(tmpdir(), 'argo-peach-command-'));

  onTestFinished(() => rm(home, { recursive: true, force: true }));

  const path = join(home, 'peach');
  const log = join(home, 'calls');
  const browser = await writeFakeBrowser(home);

  await writeFile(
    path,
    `#!/bin/sh
echo "$PEACH_CLI_IDENTITY $PEACH_ALWAYS_STREAM $*" >> '${log}'
case "$1" in
  open) echo 'preparing'; ${opening} ;;
  list) echo '${listed}' ;;
esac
`,
    { mode: 0o755 },
  );

  return {
    command: new PeachCommand(home, 'argo-test', {
      cli: () => path,
      browser: () => browser,
    }),
    calls: () => lines(log),
    browsers: () => lines(`${browser}.log`),
  };
}

const profileIn = (start: string): string =>
  /--user-data-dir=(\S+)/u.exec(start)?.[1] ?? '';

it('opens Peach’s local link in a browser of its own, off the cloud, and finds its simulator', async () => {
  const { command, calls, browsers } = await fakeCli();
  const { sim, close } = await command.open(wanted);
  onTestFinished(() => close());
  const [open] = await calls();
  const [browser = ''] = await browsers();

  expect(sim).toBe('mine');
  expect(open).toBe(
    'argo-test off open --new --ephemeral --no-stream --device iphone-16 --print-url',
  );
  expect(browser).toContain('--headless=new --remote-debugging-pipe');
  expect(browser).toContain(link('mine'));
});

it('streams the simulator’s screen to each viewer and ends it with its browser', async () => {
  const { command, browsers } = await fakeCli();
  const { connect, closed, close } = await command.open(wanted);
  const page = await connect();
  const abort = new AbortController();

  const [first] = await Promise.all(
    [1, 2].map(() => page.frames(abort.signal)[Symbol.asyncIterator]().next()),
  );

  expect(first).toMatchObject({
    value: { keyframe: true, width: 786, height: 1704 },
  });
  const [browser = ''] = await browsers();
  expect(existsSync(profileIn(browser))).toBe(true);

  await close();
  await Promise.all([closed, page.closed]);
  expect(existsSync(profileIn(browser))).toBe(false);
  await expect(page.type('a')).rejects.toThrow('closed');
});

it('says what Peach said when it gives no simulator', async () => {
  const { command } = await fakeCli(
    `echo 'Sign in with peach login.' >&2; exit 1`,
  );

  await expect(command.open(wanted)).rejects.toThrow(
    'Sign in with peach login.',
  );
});

it('ends the browser when Peach fails after its link', async () => {
  const { command, browsers } = await fakeCli(
    `echo '${link('mine')}'; sleep 0.3; echo 'The engine failed.' >&2; exit 1`,
  );

  await expect(command.open(wanted)).rejects.toThrow('The engine failed.');
  const [browser = ''] = await browsers();
  expect(existsSync(profileIn(browser))).toBe(false);
});

it('gives up an open that is no longer wanted, and leaves no browser', async () => {
  const { command, browsers } = await fakeCli(
    `echo '${link('mine')}'; exec sleep 20`,
  );

  const unwanted = new AbortController();
  const opening = command.open(unwanted.signal);

  opening.catch(() => {});
  const [browser = ''] = await browsers();
  unwanted.abort();

  await expect(opening).rejects.toThrow('aborted');
  expect(existsSync(profileIn(browser))).toBe(false);
});

it('gives up opening an app when its simulator ends', async () => {
  const { command, calls } = await fakeCli(
    `case "$*" in *9101*) exec sleep 20 ;; *) echo '${link('mine')}' ;; esac`,
  );

  const { sim, close } = await command.open(wanted);
  const opening = command.openApp(sim, 9101);

  opening.catch(() => {});
  await expect.poll(async () => (await calls()).join()).toContain('9101');
  await close();

  await expect(opening).rejects.toThrow('aborted');
});

const having = (cli?: string, browser?: string): PeachCommand =>
  new PeachCommand(tmpdir(), 'argo-test', {
    cli: () => cli,
    browser: () => browser,
  });

it('says what is missing when the CLI or a browser is not there', async () => {
  const { command } = await fakeCli();

  expect(command.installed()).toBe(true);
  expect(having().installed()).toBe(false);
  await expect(having(void 0, 'browser').open(wanted)).rejects.toThrow(
    'Peach is not installed',
  );
  await expect(having('peach').open(wanted)).rejects.toThrow(
    'needs Google Chrome',
  );
});
