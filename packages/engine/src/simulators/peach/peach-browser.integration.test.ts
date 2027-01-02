import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { writeFakeBrowser } from '#mocks/fake-browser';
import { PeachBrowser } from './peach-browser';

const opened = async (): Promise<PeachBrowser> => {
  const folder = await mkdtemp(join(tmpdir(), 'argo-fake-browser-'));

  onTestFinished(() => rm(folder, { recursive: true, force: true }));

  return PeachBrowser.open(await writeFakeBrowser(folder), 'http://localhost/');
};

it('ends with its page when that crashes, so a fresh one can open', async () => {
  const browser = await opened();
  const page = await browser.page();

  await page.send('Page.crash', {});
  await Promise.all([browser.closed, page.closed]);

  await expect(page.send('Page.enable', {})).rejects.toThrow('closed');
});

it('removes the profile of a Server that died, and no other', async () => {
  const died = spawn(process.execPath, ['--version']);

  await once(died, 'exit');

  const left = join(tmpdir(), `argo-peach-${died.pid}-left`);
  const running = join(tmpdir(), `argo-peach-${process.ppid}-running`);

  await Promise.all([left, running].map((path) => mkdir(path)));
  onTestFinished(() => rm(running, { recursive: true }));

  const browser = await opened();

  expect([existsSync(left), existsSync(running)]).toEqual([false, true]);
  await browser.close();
});
