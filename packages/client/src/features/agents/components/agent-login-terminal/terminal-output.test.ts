import { expect, it } from 'vitest';
import { TerminalOutput } from './terminal-output';

it('waits for live output and replays missed and overlapping frames in order', async () => {
  const output = new TerminalOutput();
  const first = output.read(0);

  output.receive({ cursor: 7, output: 'Sign in' });

  await expect(first).resolves.toMatchObject({ cursor: 7, output: 'Sign in' });

  output.receive({ cursor: 11, output: 'in now' });

  await expect(output.read(7)).resolves.toMatchObject({
    cursor: 11,
    output: ' now',
  });
  await expect(output.read(0)).resolves.toMatchObject({
    cursor: 11,
    output: 'Sign in now',
  });
});

it('releases an idle read when the terminal closes or its view unmounts', async () => {
  const output = new TerminalOutput();
  const waiting = output.read(0);

  output.receive({ cursor: 0, output: '', closed: true });

  await expect(waiting).resolves.toEqual({
    cursor: 0,
    output: '',
    closed: true,
  });

  const disconnected = new TerminalOutput();
  const pending = disconnected.read(0);

  disconnected.stop();

  await expect(pending).resolves.toBeNull();
});
