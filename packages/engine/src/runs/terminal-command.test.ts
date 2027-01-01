import { expect, it } from 'vitest';
import {
  TerminalCommandCapture,
  commandEcho,
  commandMarkers,
  terminalCommandInput,
} from './terminal-command';

const { begin, end } = commandMarkers;

it('types the block, then a marker line that reports what it exited with', () => {
  const input = terminalCommandInput('git status\ngit log -1');

  expect(input).toBe(
    [
      `printf '\\033]697;argo-begin\\007'`,
      'git status',
      'git log -1',
      `printf '\\033]697;argo-end;%d\\007' "$?"`,
      '',
    ].join('\r'),
  );
});

it('keeps only what the command printed between the markers', async () => {
  const capture = new TerminalCommandCapture();

  // The shell echoes the whole input back before it runs any of it.
  capture.write(`${terminalCommandInput('echo hi')}\r\n`);
  capture.write(`${begin}hi\r\n${end(0)}`);
  capture.write('\r\n$ ');

  expect(capture.done).toBe(true);
  expect(capture.exitCode).toBe(0);
  await expect(capture.text()).resolves.toBe('hi');
});

it('reports the exit code of a command that failed', async () => {
  const capture = new TerminalCommandCapture();
  capture.write(`${begin}not-a-command: not found\r\n${end(127)}`);

  expect(capture.exitCode).toBe(127);
  await expect(capture.text()).resolves.toBe('not-a-command: not found');
});

it('is unfinished until the end marker arrives', async () => {
  const capture = new TerminalCommandCapture();
  capture.write(`${begin}first\r\n`);

  expect(capture.done).toBe(false);
  expect(capture.exitCode).toBe(null);
  await expect(capture.text()).resolves.toBe('first');
});

it('draws the output as a terminal draws it, so colours and redrawn lines read as text', async () => {
  const capture = new TerminalCommandCapture();
  capture.write(`${begin}\u001b[32mpassed\u001b[0m\r\n10%\r100%\r\n${end(0)}`);

  await expect(capture.text()).resolves.toBe('passed\n100%');
});

it('holds a marker split across two chunks', async () => {
  const capture = new TerminalCommandCapture();
  const closed = end(3);
  const half = Math.floor(begin.length / 2);

  capture.write(begin.slice(0, half));
  capture.write(`${begin.slice(half)}done\r\n${closed.slice(0, -1)}`);

  expect(capture.done).toBe(false);
  capture.write(closed.slice(-1));

  expect(capture.done).toBe(true);
  expect(capture.exitCode).toBe(3);
  await expect(capture.text()).resolves.toBe('done');
});

/*
 * An interactive shell reads and echoes a line at a time, so a block's later lines are echoed
 * behind their prompt after the command has started: what it printed is only what is left.
 */
it('keeps the output and not the prompts the shell drew the command behind', async () => {
  const command = 'cd /tmp\npwd';
  const capture = new TerminalCommandCapture(commandEcho(command));
  const prompt = 'milad@mini engine % ';
  const endEcho = commandEcho(command).at(-1);

  capture.write(
    [
      begin,
      `${prompt}cd /tmp\r\n`,
      'milad@mini /tmp % pwd\r\n',
      '/tmp\r\n',
      `milad@mini /tmp % ${endEcho}\r\n`,
      end(0),
    ].join(''),
  );

  expect(capture.exitCode).toBe(0);
  await expect(capture.text()).resolves.toBe('/tmp');
});

// A line of output that reads like a later line of the block is still output.
it('takes each echoed line once, in the order it was typed', async () => {
  const command = 'grep -rn pwd notes\npwd';
  const capture = new TerminalCommandCapture(commandEcho(command));

  capture.write(
    [
      begin,
      '% grep -rn pwd notes\r\n',
      'notes:3: pwd\r\n',
      '% pwd\r\n',
      '/home\r\n',
      `% ${commandEcho(command).at(-1)}\r\n`,
      end(0),
    ].join(''),
  );

  await expect(capture.text()).resolves.toBe('notes:3: pwd\n/home');
});
